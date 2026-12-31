# CV-CAD Inspector

A **3D Computer Vision & CAD Metrology Inspection System** that scans physical parts, reconstructs watertight 3D meshes, aligns them against Reference CAD models, unwraps 360° 2D panoramic strips, and visualizes signed deviation heatmaps with GD&T and OCR analytics.

---

## Key Features

### 3D Metrology & CAD Comparison
- **Sandbox Virtual Scanner:** Simulates noisy, warped, and rotated 3D scans for testing without physical hardware.
- **Built-in CAD Library & Auto-ID:** Automatically identifies scanned parts (`Flanged_Shaft_04`, `Hex_Nut_12`, `Bracket_Block_07`) using 33-dim FPFH Cosine Similarity.
- **Noise Removal:** Voxel Grid Downsampling + Statistical Outlier Removal (SOR).
- **Coarse-to-Fine Alignment:** FPFH + RANSAC global registration followed by Point-to-Plane ICP (plus Manual 3-Point SVD/Kabsch alignment).
- **Signed Deviation Analysis:** Computes $d_i = (\mathbf{p}_i - \mathbf{q}_i) \cdot \mathbf{n}_i$ along Reference CAD normals (`-` Under-material Blue/Cyan, `OK` Emerald, `+` Over-material Amber/Red).
- **GD&T Suite:** Plane Flatness (RANSAC), Estimated Diameter, Cylindricity, Concentricity, and Perpendicularity.
- **Watertight Mesh Reconstruction:** Screened Poisson Surface Reconstruction exporting `.stl`, `.glb`, `.obj`, and `.ply`.

### 2D Panoramic, Surface & OCR
- **2D Panoramic Unwrapped Strip ($0^\circ \rightarrow 360^\circ$):** Interactive canvas strip with `Defects Only` filter and click-to-rotate 3D camera sync.
- **OCR + Semantic Identification:** Extracts text (`EasyOCR` or Sandbox fallback) and classifies it into **Part Number**, **Serial Number**, **Batch/Lot Code**, **Date Code**, or **Torque/Spec Marking**.
- **2D Surface Defect Diff:** Compares test surface images against a golden reference.

### Interactive GUI & Reporting
- **Dual Mode:** `Operator` (clean shop-floor Pass/Fail) & `Engineer` (Warp slider, Cross-Section Y-Clip).
- **Live Metrology HUD:** Real-time Diameter, Flatness, Min/Max Deviation, and % In-Tolerance overlay on the 3D viewport.
- **Click-to-Probe & Camera Presets:** `Iso`, `Top`, `Front`, `Side`, and `Full 3D` mode.
- **Traceability & Exports:** SQLite inspection history (`inspection_history.db`), SPC RMS Trend chart, and **JSON / CSV / Printable PDF** exports.

---

## Project Structure

```text
cv-cad-inspector/
├── backend/
│   ├── app/
│   │   ├── core/
│   │   │   ├── device.py          # CUDA / CPU auto-detection
│   │   │   └── history_db.py      # SQLite inspection logging
│   │   ├── hardware/
│   │   │   └── sandbox.py         # Virtual 3D scanner & 3-part CAD library
│   │   ├── metrology/
│   │   │   └── icp_engine.py      # Denoising, FPFH+RANSAC, ICP, GD&T, Poisson
│   │   ├── vision/
│   │   │   └── ocr_engine.py      # OCR + semantic text classification
│   │   └── main.py                # FastAPI endpoints
│   ├── tests/
│   │   └── test_core.py           # Unit tests
│   └── requirements.txt
├── frontend/
│   └── index.html                 # Three.js + TailwindCSS 3D GUI
├── launch.bat                     # One-click Windows launcher
├── app_icon.ico                   # Desktop shortcut icon
├── CHANGELOG.md
└── FUTURE_CHANGES.md
```

---

## Quick Start

### Option 1: One-Click Desktop Launcher (Windows)
Double-click **CV-CAD Inspector** on your Desktop (or run `launch.bat`) to start the FastAPI backend and open the 3D UI automatically.

### Option 2: Manual Start
```powershell
cd "d:\projects\my dump\cv-cad-inspector\backend"
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
Then open `frontend/index.html` in your browser.

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server status, active CAD, and `CUDA`/`CPU` device |
| `POST` | `/api/cad/upload` | Upload Reference CAD (`.stl`, `.obj`, `.ply`, `.glb`, `.gltf`, `.xyz`) |
| `POST` | `/api/scan/sandbox` | Run 360° sandbox scan + ICP + GD&T + 2D panorama |
| `POST` | `/api/scan/auto-identify` | Auto-identify part from CAD library and run ICP |
| `POST` | `/api/scan/reconstruct?fmt=stl` | Export watertight mesh (`stl`, `glb`, `obj`, `ply`) |
| `POST` | `/api/scan/manual-align` | Compute 4×4 transform from 3+ clicked point pairs |
| `POST` | `/api/vision/ocr` | Extract & classify text markings |
| `POST` | `/api/vision/surface-diff` | Compare test vs. golden 2D surface image |
| `GET` | `/api/history` | Fetch recent SQLite inspection logs |

---

## Running Tests
```powershell
cd "d:\projects\my dump\cv-cad-inspector\backend"
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```
