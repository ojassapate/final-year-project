# Future Changes & Roadmap

## Planned Metrology & CV Upgrades
- [ ] **GD&T Primitive Fitting (RANSAC):** Measure Flatness, Bore Diameter, Cylindricity, and Concentricity.
- [ ] **Parametric STEP Export:** Fit analytic primitives via `cadquery` / OpenCASCADE to export `.step` files.
- [ ] **2D Part ID & OCR:** Integrate `YOLOv8` + `PaddleOCR` for automatic part recognition and serial logging.

## Planned Hardware Integration (RPi 5 + ESP32-S3)
- [ ] **ESP32-S3 Firmware:** Stepper turntable + dual 650nm line laser + white LED ring serial controller.
- [ ] **RPi 5 Capture Agent:** Synchronized RGB + laser-line slicing with sub-pixel centerline extraction.
- [ ] **ChArUco Calibration Wizard:** Camera intrinsics ($K$) and 3D laser-plane calibration UI.

## Planned Production Features
- [ ] **Inspection History Database:** SQLite / PostgreSQL logging of all scans and Pass/Fail results.
- [ ] **PDF Report Export:** Printable shop-floor inspection reports with 3D heatmap snapshots.


---

## Computer Vision & 3D Metrology Upgrades

1. **Camera Calibration & Hand-Eye / Sensor-to-Turntable Calibration**
   - *Reason:* Intrinsic (focal length, lens distortion) and extrinsic (2D RGB camera ↔ 3D scanner ↔ turntable axis) calibration is required to map 2D bore measurements and 3D point clouds to accurate real-world millimeters.
2. **Live Camera Stream & Hardware Driver Abstraction (GigE / USB3 / RealSense / OpenCV)**
   - *Reason:* Replace sandboxed sensors with a hardware abstraction layer (OpenCV `VideoCapture`, GenICam/Harvesters, depth-camera SDKs) to ingest live frames and point clouds.
3. **2D-to-3D Projection / Defect Back-Projection**
   - *Reason:* Clicking a scratch or pit in the 2D RGB image or 360° panoramic strip should highlight the exact `(X, Y, Z)` location on the 3D CAD model.
4. **Real Bore / Circle / Edge Metrology (Hough Circles / Sub-pixel Edge Detection)**
   - *Reason:* Replace static bore fallback values with sub-pixel edge fitting (e.g., Canny + RANSAC circle fitting) to measure actual bore diameters, roundness, and center-to-center distances.
5. **Lighting & Exposure Control + Glare/Reflection Filtering**
   - *Reason:* Metallic machined parts cause specular highlights that corrupt 2D OCR and 3D scans; auto-exposure bracketing (HDR) and glare masking prevent false defects.
6. **Automated Defect Classification (Scratch, Pit, Burr, Dent, Missing Feature)**
   - *Reason:* Upgrade luminance-diff thresholding to a lightweight CNN/YOLO/segmentation or morphological classifier to distinguish harmless oil/dust from real surface defects.
7. **Datum-Based GD&T Alignment (3-2-1 / Datum A-B-C)**
   - *Reason:* Best-fit ICP distributes error evenly across the part; engineering metrology requires locking alignment to functional datums (e.g., Datum A plane, Datum B bore).
8. **Golden-Part / Master-Part Baseline & Drift Alerts**
   - *Reason:* Comparing against a scanned "golden" part and tracking SPC control limits (`Cp`, `Cpk`, `UCL`/`LCL` rule violations) catches tool wear before parts fail inspection.

---

## Planned Feature Upgrade Suite

- [ ] **Noise Cancellation (Adaptive 3D Denoising):** Configurable Voxel Grid Downsampling, Statistical Outlier Removal (SOR: `nb_neighbors`, `std_ratio`), and Radius Outlier Removal (ROR) with `Light` / `Balanced` / `Aggressive` presets, `POST /api/scan/denoise`, and before/after point count stats.
- [ ] **Dot Identification (Fiducial / Marker / Pit Detection):** OpenCV `SimpleBlobDetector` / `HoughCircles` detector in `backend/app/vision/dot_detector.py`, `POST /api/vision/detect-dots` with sandbox fallback, and numbered target ring overlays (`D1`, `D2`, …) in the 2D/RGB panel.
- [ ] **RANSAC Algorithm Suite (Geometry Fitting & Alignment):**
  - Tunable `segment_plane` (`distance_threshold`, `ransac_n`, `num_iterations`) via `POST /api/scan/ransac-plane` returning plane equation `[a, b, c, d]`, inliers/outliers, and inlier ratio.
  - Exposed FPFH + RANSAC global registration diagnostics (`inlier_count`, `inlier_ratio`, `fitness`, `inlier_rmse`, `4×4` transform) and 3D inlier/outlier highlight toggle.
- [ ] **Point Cloud Object Identification (Multi-Object Segmentation + Classification):** RANSAC plane/table removal + Open3D DBSCAN clustering (`eps`, `min_points`) + per-cluster FPFH cosine-similarity classification via `POST /api/scan/identify-objects`, with color-coded 3D bounding boxes and a clickable object list.

### Phased Rollout
1. **Phase 1:** Noise cancellation presets + ROR + stats response (`icp_engine.py`, `main.py`).
2. **Phase 2:** Dot identification (`dot_detector.py`, `main.py`).
3. **Phase 3:** RANSAC plane segmentation & global registration diagnostics (`icp_engine.py`, `main.py`).
4. **Phase 4:** Point cloud object identification (`icp_engine.py`, `main.py`).
5. **Phase 5:** Frontend controls, dot overlays, RANSAC inlier toggle, and object list (`client.js`, `index.html`).
6. **Phase 6:** Unit tests for all 4 features (`backend/tests/test_features.py`).
