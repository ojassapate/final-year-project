# Changelog

## [0.2.0] - 2026-12-18
### Added
- **FPFH + RANSAC Coarse Alignment** (`coarse_fpfh_ransac`) before Point-to-Plane ICP.
- **Noise Removal** (`denoise_point_cloud`) using Voxel Downsampling + Statistical Outlier Removal.
- **Signed Deviation** calculation along reference surface normals (`min_deviation_mm`, `max_deviation_mm`, `rms_deviation_mm`).
- **CAD Upload** (`POST /api/cad/upload`) for `.stl`, `.obj`, and `.ply` files.
- **Watertight Mesh Reconstruction** (`POST /api/scan/reconstruct`) using Screened Poisson Surface Reconstruction.
- **Full GUI** (`frontend/index.html`) with Operator/Engineer modes, Cross-Section Y-Clip, Camera Presets, Click-to-Probe, and JSON report export.
- **Desktop Launcher** (`launch.bat` + `app_icon.ico`).

## [0.1.0] - 2026-12-18
### Added
- Initial FastAPI backend, Open3D Sandbox generator, and Three.js 3D Deviation Heatmap prototype.
