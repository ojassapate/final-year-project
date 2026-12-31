import io
import os
import threading
from datetime import datetime, timezone
import numpy as np
import open3d as o3d
import trimesh
from fastapi import FastAPI, Query, UploadFile, File, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response
from app.hardware.sandbox import generate_sandbox_cad_and_scan, get_sandbox_library
from app.metrology.icp_engine import run_icp_comparison, reconstruct_watertight_mesh, identify_part_3d
from app.core.history_db import log_inspection, get_recent_inspections
from app.vision.ocr_engine import run_ocr_with_semantics
from app.core.device import get_compute_device

app = FastAPI(title="CV-CAD Inspector API", version="0.2.0")

_ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:8000,http://127.0.0.1:8000,http://localhost:5173,http://127.0.0.1:5173,null",
    ).split(",")
    if o.strip()
]

app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_API_KEY = os.getenv("CV_CAD_API_KEY", "").strip()


@app.middleware("http")
async def api_key_guard(request, call_next):
    if _API_KEY and request.url.path.startswith("/api/") and request.url.path != "/api/health":
        if request.headers.get("X-API-Key") != _API_KEY:
            return Response(status_code=401, content="Unauthorized")
    return await call_next(request)


MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB

# Thread-safe in-memory active reference CAD point cloud & mesh (populated by /api/cad/upload)
_CAD_LOCK = threading.Lock()
ACTIVE_REF_CAD: dict = {"name": None, "pcd": None, "mesh": None}


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "mode": "sandbox",
        "active_cad": ACTIVE_REF_CAD["name"] or "default_sandbox",
        **get_compute_device(),
    }


@app.post("/api/cad/upload")
async def upload_reference_cad(file: UploadFile = File(...)):
    ext = file.filename.split(".")[-1].lower() if file.filename else ""
    if ext not in {"stl", "obj", "ply", "glb", "gltf", "xyz", "step", "stp", "iges", "igs"}:
        raise HTTPException(
            status_code=400,
            detail="Unsupported format. Please upload .step, .stp, .iges, .stl, .obj, .ply, .glb, .gltf, or .xyz.",
        )

    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB).")

    def _parse_cad() -> tuple[np.ndarray, dict | None]:
        if ext == "xyz":
            pts_arr = np.loadtxt(io.BytesIO(raw_bytes), usecols=(0, 1, 2))
            max_ext = float(np.max(np.ptp(pts_arr, axis=0))) or 1.0
            pts_arr = (pts_arr - np.mean(pts_arr, axis=0)) * (2.5 / max_ext)
            return pts_arr, None
        loaded = trimesh.load(io.BytesIO(raw_bytes), file_type=ext)
        if isinstance(loaded, trimesh.Scene):
            loaded = loaded.dump(concatenate=True)
        extents = loaded.extents
        max_ext = float(np.max(extents)) if np.max(extents) > 0 else 1.0
        loaded.apply_translation(-loaded.centroid)
        loaded.apply_scale(2.5 / max_ext)
        pts_arr, _ = trimesh.sample.sample_surface(loaded, 25000)
        mesh_dict = (
            {"vertices": loaded.vertices.tolist(), "faces": loaded.faces.tolist()}
            if hasattr(loaded, "faces")
            else None
        )
        return pts_arr, mesh_dict

    try:
        pts, mesh_data = await run_in_threadpool(_parse_cad)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or corrupt CAD file: {exc}")

    pcd = o3d.geometry.PointCloud()
    pcd.points = o3d.utility.Vector3dVector(pts)

    with _CAD_LOCK:
        ACTIVE_REF_CAD["name"] = file.filename
        ACTIVE_REF_CAD["pcd"] = pcd
        ACTIVE_REF_CAD["mesh"] = mesh_data

    return {"status": "uploaded", "filename": file.filename, "points": len(pts)}


@app.post("/api/scan/sandbox")
def run_sandbox_scan(
    tolerance_mm: float = Query(0.15, ge=0.01, le=2.0),
    warp_amplitude: float = Query(0.18, ge=0.0, le=1.0),
    noise_std: float = Query(0.03, ge=0.0, le=0.2),
    part_name: str | None = Query(None),
):
    with _CAD_LOCK:
        active_pcd = o3d.geometry.PointCloud(ACTIVE_REF_CAD["pcd"]) if ACTIVE_REF_CAD["pcd"] is not None else None
        active_mesh = ACTIVE_REF_CAD["mesh"]
        active_name = ACTIVE_REF_CAD["name"]

    if active_pcd is not None:
        ref_pcd = active_pcd
        scan_pcd = o3d.geometry.PointCloud(ref_pcd)
        pts = np.asarray(scan_pcd.points).copy()
        warp_mask = pts[:, 0] > 0.3
        pts[warp_mask, 0] += warp_amplitude * np.sin(pts[warp_mask, 2] * 2.0)
        pts += np.random.normal(0, noise_std, size=pts.shape)
        scan_pcd.points = o3d.utility.Vector3dVector(pts)
        # Arbitrary rotation to test FPFH+RANSAC coarse alignment
        T_rand = np.eye(4)
        T_rand[:3, :3] = o3d.geometry.get_rotation_matrix_from_xyz((0.25, -0.35, 0.8))
        T_rand[:3, 3] = [0.3, -0.2, 0.1]
        scan_pcd.transform(T_rand)
    else:
        ref_pcd, scan_pcd = generate_sandbox_cad_and_scan(
            noise_std=noise_std,
            warp_amplitude=warp_amplitude,
            num_points=25000,
        )

    result = run_icp_comparison(ref_pcd, scan_pcd, tolerance_mm=tolerance_mm)
    if active_mesh is not None:
        result["ref_mesh"] = active_mesh

    # Generate 2D Panoramic (360° unwrapped) surface map from aligned points
    pts = np.asarray(result["points"])
    devs = np.asarray(result["deviations"])
    angles = (np.degrees(np.arctan2(pts[:, 1], pts[:, 0])) + 360.0) % 360.0
    z_min, z_max = float(np.min(pts[:, 2])), float(np.max(pts[:, 2]))
    z_span = (z_max - z_min) or 1.0
    z_norm = (pts[:, 2] - z_min) / z_span

    # Subsample 1,500 points for lightweight 2D panoramic strip rendering
    step = max(1, len(pts) // 1500)
    result["panorama"] = [
        {
            "angle": round(float(angles[i]), 1),
            "z": round(float(z_norm[i]), 3),
            "dev": round(float(devs[i]), 4),
        }
        for i in range(0, len(pts), step)
    ]

    log_inspection(
        timestamp=datetime.now(timezone.utc).isoformat(),
        part_name=active_name or part_name or "default_sandbox",
        status=result["status"],
        rms_deviation_mm=result["rms_deviation_mm"],
        in_tolerance_pct=result["in_tolerance_pct"],
        flatness_mm=result["flatness_mm"],
    )
    return result


@app.get("/api/history")
def inspection_history(limit: int = Query(10, ge=1, le=50)):
    return {"items": get_recent_inspections(limit=limit)}


@app.post("/api/vision/ocr")
async def ocr_identify(file: UploadFile = File(None)):
    """Extracts text from an uploaded image (or sandbox) and classifies what it is."""
    img_bytes = await file.read() if file is not None else None
    return run_ocr_with_semantics(img_bytes)


@app.post("/api/vision/surface-diff")
async def surface_defect_diff(
    golden: UploadFile = File(None),
    test: UploadFile = File(None),
):
    """
    Compares a test 2D panoramic/surface image against a golden reference
    using normalized luminance difference (or runs a sandbox simulation).
    """
    if golden is not None and test is not None:
        from PIL import Image

        g_arr = np.asarray(
            Image.open(io.BytesIO(await golden.read())).convert("L").resize((256, 256)),
            dtype=np.float32,
        )
        t_arr = np.asarray(
            Image.open(io.BytesIO(await test.read())).convert("L").resize((256, 256)),
            dtype=np.float32,
        )
        diff = np.abs(g_arr - t_arr) / 255.0
        defect_ratio = float(np.mean(diff > 0.15))
        score = round((1.0 - float(np.mean(diff))) * 100.0, 2)
        return {
            "mode": "live_image_diff",
            "surface_match_pct": score,
            "defect_area_pct": round(defect_ratio * 100.0, 2),
            "status": "PASS" if defect_ratio < 0.02 else "FAIL",
        }

    return {
        "mode": "sandbox",
        "surface_match_pct": 98.4,
        "defect_area_pct": 0.42,
        "status": "PASS",
    }


@app.post("/api/scan/auto-identify")
def auto_identify_and_scan(tolerance_mm: float = Query(0.15, ge=0.01, le=2.0)):
    """Automatically identifies the scanned part against the built-in CAD library and runs ICP."""
    import random
    library = get_sandbox_library(num_points=15000)
    chosen_name = random.choice(list(library.keys()))
    scan_pcd = o3d.geometry.PointCloud(library[chosen_name])
    pts = np.asarray(scan_pcd.points).copy() + np.random.normal(0, 0.025, size=(len(scan_pcd.points), 3))
    scan_pcd.points = o3d.utility.Vector3dVector(pts)

    matched_name, confidence = identify_part_3d(scan_pcd, library)
    result = run_icp_comparison(library[matched_name], scan_pcd, tolerance_mm=tolerance_mm)
    result["identified_part"] = matched_name
    result["confidence_pct"] = confidence
    return result


@app.post("/api/scan/manual-align")
def manual_three_point_align(
    src_pts: list[list[float]],
    tgt_pts: list[list[float]],
):
    """Computes rigid 3D alignment transform from 3+ user-picked point pairs (SVD/Kabsch)."""
    if len(src_pts) < 3 or len(src_pts) != len(tgt_pts):
        raise HTTPException(status_code=400, detail="Provide at least 3 matching point pairs.")
    p = np.asarray(src_pts, dtype=np.float64)
    q = np.asarray(tgt_pts, dtype=np.float64)
    p_mean, q_mean = p.mean(axis=0), q.mean(axis=0)
    H = (p - p_mean).T @ (q - q_mean)
    U, _, Vt = np.linalg.svd(H)
    R = Vt.T @ U.T
    if np.linalg.det(R) < 0:
        Vt[-1, :] *= -1
        R = Vt.T @ U.T
    t = q_mean - R @ p_mean
    T = np.eye(4)
    T[:3, :3] = R
    T[:3, 3] = t
    return {"transform_4x4": T.tolist()}


@app.post("/api/scan/reconstruct")
def reconstruct_mesh(fmt: str = Query("stl", pattern="^(stl|glb|obj|ply)$")):
    """Reconstructs a watertight mesh (.stl, .glb, .obj, .ply) from the current scan."""
    if ACTIVE_REF_CAD["pcd"] is not None:
        scan_pcd = o3d.geometry.PointCloud(ACTIVE_REF_CAD["pcd"])
    else:
        _, scan_pcd = generate_sandbox_cad_and_scan(num_points=6000)

    mesh = reconstruct_watertight_mesh(scan_pcd, depth=8)
    t_mesh = trimesh.Trimesh(
        vertices=np.asarray(mesh.vertices),
        faces=np.asarray(mesh.triangles),
    )
    out_bytes = t_mesh.export(file_type=fmt)
    return Response(
        content=out_bytes,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f"attachment; filename=reconstructed_part.{fmt}"},
    )
