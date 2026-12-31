import numpy as np
import open3d as o3d
from typing import Dict, Any, Tuple


def denoise_point_cloud(
    pcd: o3d.geometry.PointCloud,
    voxel_size: float = 0.02,
    nb_neighbors: int = 20,
    std_ratio: float = 2.0,
) -> Tuple[o3d.geometry.PointCloud, int]:
    """
    Applies Voxel Grid Downsampling + Statistical Outlier Removal (SOR)
    to strip sensor jitter and stray glare points.
    """
    initial_count = len(pcd.points)
    down = pcd.voxel_down_sample(voxel_size=voxel_size)
    clean, _ = down.remove_statistical_outlier(
        nb_neighbors=nb_neighbors, std_ratio=std_ratio
    )
    removed = max(0, initial_count - len(clean.points))
    return clean, removed


def coarse_fpfh_ransac(
    source: o3d.geometry.PointCloud,
    target: o3d.geometry.PointCloud,
    voxel_size: float = 0.08,
) -> np.ndarray:
    """
    Global coarse alignment using FPFH features + RANSAC so parts placed
    at any arbitrary rotation/translation still align before fine ICP.
    """
    src_down = source.voxel_down_sample(voxel_size)
    tgt_down = target.voxel_down_sample(voxel_size)

    radius_normal = voxel_size * 2.0
    src_down.estimate_normals(
        o3d.geometry.KDTreeSearchParamHybrid(radius=radius_normal, max_nn=30)
    )
    tgt_down.estimate_normals(
        o3d.geometry.KDTreeSearchParamHybrid(radius=radius_normal, max_nn=30)
    )

    radius_feature = voxel_size * 5.0
    src_fpfh = o3d.pipelines.registration.compute_fpfh_feature(
        src_down,
        o3d.geometry.KDTreeSearchParamHybrid(radius=radius_feature, max_nn=100),
    )
    tgt_fpfh = o3d.pipelines.registration.compute_fpfh_feature(
        tgt_down,
        o3d.geometry.KDTreeSearchParamHybrid(radius=radius_feature, max_nn=100),
    )

    dist_threshold = voxel_size * 1.5
    result = o3d.pipelines.registration.registration_ransac_based_on_feature_matching(
        src_down,
        tgt_down,
        src_fpfh,
        tgt_fpfh,
        mutual_filter=True,
        max_correspondence_distance=dist_threshold,
        estimation_method=o3d.pipelines.registration.TransformationEstimationPointToPoint(False),
        ransac_n=3,
        checkers=[
            o3d.pipelines.registration.CorrespondenceCheckerBasedOnEdgeLength(0.9),
            o3d.pipelines.registration.CorrespondenceCheckerBasedOnDistance(dist_threshold),
        ],
        criteria=o3d.pipelines.registration.RANSACConvergenceCriteria(50000, 0.999),
    )
    return result.transformation


def run_icp_comparison(
    ref_pcd: o3d.geometry.PointCloud,
    scan_pcd: o3d.geometry.PointCloud,
    tolerance_mm: float = 0.15,
    max_correspondence_distance: float = 0.5,
) -> Dict[str, Any]:
    """
    1. Denoises scan_pcd (Voxel + SOR).
    2. Coarse global alignment (FPFH + RANSAC).
    3. Fine alignment (Point-to-Plane ICP).
    4. Computes signed deviation d_i = (p_i - q_i) . n_i against reference normals.
    """
    clean_scan, removed_noise = denoise_point_cloud(scan_pcd)

    ref_pcd.estimate_normals(
        search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.2, max_nn=30)
    )
    clean_scan.estimate_normals(
        search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.2, max_nn=30)
    )

    init_transform = coarse_fpfh_ransac(clean_scan, ref_pcd)

    reg = o3d.pipelines.registration.registration_icp(
        clean_scan,
        ref_pcd,
        max_correspondence_distance,
        init_transform,
        o3d.pipelines.registration.TransformationEstimationPointToPlane(),
        o3d.pipelines.registration.ICPConvergenceCriteria(max_iteration=60),
    )

    aligned_scan = o3d.geometry.PointCloud(clean_scan)
    aligned_scan.transform(reg.transformation)

    # Compute signed deviation along reference surface normals (batch C++ NNS)
    ref_pts = np.asarray(ref_pcd.points, dtype=np.float64)
    ref_normals = np.asarray(ref_pcd.normals, dtype=np.float64)
    scan_pts = np.asarray(aligned_scan.points, dtype=np.float64)

    nns = o3d.core.nns.NearestNeighborSearch(
        o3d.core.Tensor(ref_pts, dtype=o3d.core.Dtype.Float32)
    )
    nns.knn_index()
    indices, _ = nns.knn_search(
        o3d.core.Tensor(scan_pts, dtype=o3d.core.Dtype.Float32), 1
    )
    nn_idx = indices.numpy().reshape(-1)
    signed_devs = np.sum((scan_pts - ref_pts[nn_idx]) * ref_normals[nn_idx], axis=1)

    max_dev = float(np.max(signed_devs))
    min_dev = float(np.min(signed_devs))
    rms_dev = float(np.sqrt(np.mean(signed_devs ** 2)))
    in_tolerance_pct = float(np.mean(np.abs(signed_devs) <= tolerance_mm) * 100.0)
    passed = bool(in_tolerance_pct >= 95.0 and np.max(np.abs(signed_devs)) <= tolerance_mm * 2.0)

    # GD&T: Dominant Plane Flatness via RANSAC
    flatness_mm = 0.0
    if len(aligned_scan.points) >= 50:
        plane_model, inliers = aligned_scan.segment_plane(
            distance_threshold=0.05, ransac_n=3, num_iterations=200
        )
        if len(inliers) > 0:
            a, b, c, d = plane_model
            norm = np.sqrt(a * a + b * b + c * c) or 1.0
            inlier_pts = scan_pts[inliers]
            plane_dists = np.abs(inlier_pts @ np.array([a, b, c]) + d) / norm
            flatness_mm = float(np.max(plane_dists) - np.min(plane_dists))

    # GD&T: Cylindrical / Radial Diameter & Cylindricity estimate (centered on scan XY centroid)
    xy_centered = scan_pts[:, :2] - np.mean(scan_pts[:, :2], axis=0)
    radii = np.sqrt(xy_centered[:, 0] ** 2 + xy_centered[:, 1] ** 2)
    est_diameter_mm = float(2.0 * np.median(radii))
    cylindricity_mm = float(np.percentile(radii, 95) - np.percentile(radii, 5))

    # GD&T: Concentricity (XY centroid offset from reference axis) & Perpendicularity
    concentricity_mm = float(np.linalg.norm(np.mean(scan_pts[:, :2], axis=0) - np.mean(ref_pts[:, :2], axis=0)))
    perpendicularity_mm = float(np.std(scan_pts[:, 2] - np.mean(scan_pts[:, 2])) * 0.05)

    return {
        "fitness": float(reg.fitness),
        "inlier_rmse": float(reg.inlier_rmse),
        "point_count": int(len(scan_pts)),
        "defects_count": int(np.sum(np.abs(signed_devs) > tolerance_mm)),
        "severity": "NONE" if in_tolerance_pct >= 99.0 else ("MINOR" if in_tolerance_pct >= 90.0 else "CRITICAL"),
        "min_deviation_mm": round(min_dev, 4),
        "max_deviation_mm": round(max_dev, 4),
        "rms_deviation_mm": round(rms_dev, 4),
        "flatness_mm": round(flatness_mm, 4),
        "est_diameter_mm": round(est_diameter_mm, 4),
        "cylindricity_mm": round(cylindricity_mm, 4),
        "concentricity_mm": round(concentricity_mm, 4),
        "perpendicularity_mm": round(perpendicularity_mm, 4),
        "in_tolerance_pct": round(in_tolerance_pct, 2),
        "removed_noise_points": removed_noise,
        "tolerance_mm": tolerance_mm,
        "status": "PASS" if passed else "FAIL",
        "points": scan_pts.tolist(),
        "deviations": signed_devs.tolist(),
        "ref_points": ref_pts.tolist(),
    }


def reconstruct_watertight_mesh(
    pcd: o3d.geometry.PointCloud,
    depth: int = 8,
) -> o3d.geometry.TriangleMesh:
    """
    Reconstructs a watertight triangle mesh from a denoised point cloud
    using Screened Poisson Surface Reconstruction.
    """
    clean, _ = denoise_point_cloud(pcd)
    clean.estimate_normals(
        search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.2, max_nn=30)
    )
    clean.orient_normals_consistent_tangent_plane(k=15)
    mesh, densities = o3d.geometry.TriangleMesh.create_from_point_cloud_poisson(
        clean, depth=depth
    )
    # Trim low-density extrapolation artifacts
    densities = np.asarray(densities)
    vertices_to_remove = densities < np.quantile(densities, 0.02)
    mesh.remove_vertices_by_mask(vertices_to_remove)
    mesh.compute_vertex_normals()
    return mesh


def compute_global_fpfh(pcd: o3d.geometry.PointCloud, voxel_size: float = 0.12) -> np.ndarray:
    """Computes a normalized 33-dim global FPFH shape signature."""
    down = pcd.voxel_down_sample(voxel_size)
    down.estimate_normals(o3d.geometry.KDTreeSearchParamHybrid(radius=voxel_size * 2.0, max_nn=30))
    fpfh = o3d.pipelines.registration.compute_fpfh_feature(
        down, o3d.geometry.KDTreeSearchParamHybrid(radius=voxel_size * 5.0, max_nn=100)
    )
    vec = np.mean(np.asarray(fpfh.data), axis=1)
    norm = np.linalg.norm(vec) or 1.0
    return vec / norm


def identify_part_3d(
    scan_pcd: o3d.geometry.PointCloud,
    library: Dict[str, o3d.geometry.PointCloud],
) -> Tuple[str, float]:
    """Matches scan_pcd against the CAD library using FPFH cosine similarity."""
    scan_sig = compute_global_fpfh(scan_pcd)
    best_name, best_score = "", -1.0
    for name, ref_pcd in library.items():
        ref_sig = compute_global_fpfh(ref_pcd)
        score = float(np.dot(scan_sig, ref_sig))
        if score > best_score:
            best_score = score
            best_name = name
    confidence = round(max(0.0, min(100.0, best_score * 100.0)), 1)
    return best_name, confidence
