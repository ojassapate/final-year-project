import numpy as np
import open3d as o3d
from typing import Tuple


def generate_sandbox_cad_and_scan(
    noise_std: float = 0.04,
    warp_amplitude: float = 0.18,
    num_points: int = 8000,
) -> Tuple[o3d.geometry.PointCloud, o3d.geometry.PointCloud]:
    """
    Sandbox virtual hardware:
    Generates a reference CAD mesh (a flanged cylinder / mechanical part)
    and a simulated noisy/warped 3D scan point cloud.
    """
    # Create a composite mechanical reference part (cylinder + box flange)
    cyl = o3d.geometry.TriangleMesh.create_cylinder(radius=1.0, height=2.5, resolution=40)
    cyl.translate((0, 0, 1.25))
    base = o3d.geometry.TriangleMesh.create_box(width=2.6, height=2.6, depth=0.4)
    base.translate((-1.3, -1.3, 0.0))

    ref_mesh = cyl + base
    ref_mesh.compute_vertex_normals()

    ref_pcd = ref_mesh.sample_points_uniformly(number_of_points=num_points)

    # Create simulated scan: clone, add slight misalignment, local warp, and sensor noise
    scan_pcd = o3d.geometry.PointCloud(ref_pcd)
    pts = np.asarray(scan_pcd.points).copy()

    # Localized manufacturing defect / warp on one side
    warp_mask = pts[:, 0] > 0.5
    pts[warp_mask, 0] += warp_amplitude * np.sin(pts[warp_mask, 2] * 2.0)

    # Gaussian sensor noise
    pts += np.random.normal(0, noise_std, size=pts.shape)
    scan_pcd.points = o3d.utility.Vector3dVector(pts)

    # Slight initial pose offset (simulating placement on turntable)
    T_init = np.eye(4)
    T_init[:3, :3] = o3d.geometry.get_rotation_matrix_from_xyz((0.05, -0.04, 0.12))
    T_init[:3, 3] = [0.15, -0.10, 0.05]
    scan_pcd.transform(T_init)

    return ref_pcd, scan_pcd


def get_sandbox_library(num_points: int = 3000) -> dict[str, o3d.geometry.PointCloud]:
    """Generates a built-in 3-part mechanical CAD library for auto-identification."""
    # 1. Flanged Shaft
    cyl = o3d.geometry.TriangleMesh.create_cylinder(radius=1.0, height=2.5, resolution=30)
    cyl.translate((0, 0, 1.25))
    base = o3d.geometry.TriangleMesh.create_box(width=2.6, height=2.6, depth=0.4)
    base.translate((-1.3, -1.3, 0.0))
    shaft = (cyl + base).sample_points_uniformly(num_points)

    # 2. Hex / Ring Nut
    ring = o3d.geometry.TriangleMesh.create_torus(torus_radius=1.0, tube_radius=0.35, radial_resolution=24, tubular_resolution=16)
    nut = ring.sample_points_uniformly(num_points)

    # 3. Bracket Block
    b1 = o3d.geometry.TriangleMesh.create_box(width=2.4, height=1.2, depth=0.4)
    b2 = o3d.geometry.TriangleMesh.create_box(width=0.4, height=1.2, depth=1.8)
    bracket = (b1 + b2).sample_points_uniformly(num_points)

    return {
        "Flanged_Shaft_04": shaft,
        "Hex_Nut_12": nut,
        "Bracket_Block_07": bracket,
    }
