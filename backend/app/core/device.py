import open3d as o3d


def get_compute_device() -> dict:
    """Detects whether Open3D CUDA is available, falling back to CPU."""
    cuda_available = False
    try:
        cuda_available = bool(o3d.core.cuda.is_available())
    except Exception:
        cuda_available = False

    return {
        "device": "CUDA" if cuda_available else "CPU",
        "cuda_available": cuda_available,
    }
