# CV-CAD Inspector Production Upgrade Roadmap

## 1. Executive Goal

Upgrade CV-CAD Inspector from a functional sandbox prototype into a reliable, maintainable Windows desktop application for shop-floor inspection.

The upgrade prioritizes:

- Accurate, reproducible 3D alignment and deviation measurements
- A stable REST API with typed request/response contracts
- Explicit operator and engineer roles
- Persistent, auditable inspection records
- Accurate CAD and mesh handling
- A responsive, resilient frontend that does not silently switch to synthetic fallback during failures
- Hardware-ready interfaces that can later be connected to a turntable, cameras, and line lasers
- Automated tests covering metrology algorithms, API behavior, UI behavior, and export/reporting

The implementation should remain local-first and Windows-desktop-oriented. Sandboxed scanning remains the default validation path until physical hardware is available.

## 2. Technical Core Proposal

Split the prototype into clear domain boundaries and make measurement pipelines deterministic and observable.

### Core principles

- **Single source of truth:** One scan model owns the reference CAD, aligned scan, deviations, GD&T metrics, panorama, and report metadata.
- **Explicit units:** Internal CAD coordinates and inspection metrics use millimetres everywhere. Scale and unit conversion are handled during CAD import and documented in the API.
- **Deterministic execution:** The sandbox uses seeded noise and warp options for repeatable tests. Random production behavior is not used.
- **Fail explicitly:** Backend errors are returned with useful status codes and diagnostic identifiers. The frontend disables unavailable features instead of manufacturing plausible fallback results.
- **Additive migration:** Preserve existing API endpoints, but add versioned response fields and deprecate only after compatibility checks.

### Recommended package layout

```text
backend/app/
  api/
    routes/
    schemas/
  core/
    config.py
    device.py
    logging.py
    errors.py
  domain/
    part.py
    scan.py
    metrology.py
    report.py
  metrology/
    preprocess.py
    registration.py
    deviation.py
    gdt.py
    reconstruction.py
  hardware/
    base.py
    sandbox.py
    line_laser.py
    turntable.py
  persistence/
    migrations/
    repositories/
    models.py
  vision/
    ocr_engine.py
    surface_diff.py
  services/
  main.py

frontend/
  src/
    api/
    components/
    state/
    views/
    services/
    styles/
  tests/
```

### Initial decisions

| Area | Decision |
|---|---|
| Backend framework | FastAPI with Pydantic models |
| Local database | SQLite initially, behind a repository interface |
| Desktop packaging | Keep launcher initially; later package with PyInstaller or a small Electron/Tauri shell |
| Frontend | Gradually migrate inline HTML/JavaScript to a local Vite-based application |
| 3D rendering | Three.js |
| CAD storage | Persist normalized mesh metadata and source files; do not rely on process memory |
| Hardware abstraction | Common scanner, turntable, and imaging interfaces |
| Authentication | Local role-aware session with Operator and Engineer roles |
| API compatibility | Keep existing endpoints while introducing `/api/v1` |

## 3. Target Architecture

### Runtime components

1. **Frontend**
   - Operator and engineer workspaces
   - CAD/scan/upload workflows
   - 3D point-cloud and mesh viewer
   - Panorama, histograms, SPC, reporting, and OCR UI

2. **FastAPI application**
   - Route and schema validation
   - Authentication and authorization
   - Job lifecycle and inspection persistence
   - File and mesh storage
   - Hardware adapter orchestration

3. **Domain services**
   - CAD import and normalization
   - Scan registration
   - Deviation calculation
   - GD&T fitting
   - Mesh reconstruction
   - Report generation

4. **Metrology engine**
   - Preprocessing
   - Coarse and fine alignment
   - Signed nearest-surface deviation
   - Robust primitive fitting
   - Part identification

5. **Persistence**
   - Inspection records
   - CAD catalog
   - Users and roles
   - Scan artifacts and report files
   - Job status and telemetry

6. **Hardware adapters**
   - Sandbox scanner
   - Future RGB camera
   - Future line-laser scanner
   - Future turntable controller

### Scan pipeline

```text
Import CAD
  -> validate units and geometry
  -> normalize only for visualization
  -> preserve original physical scale
  -> generate reference point cloud

Acquire or simulate scan
  -> validate point bounds
  -> denoise and downsample
  -> estimate normals

Register
  -> coarse FPFH/RANSAC
  -> fallback registration strategy
  -> point-to-plane ICP
  -> convergence and fitness validation

Measure
  -> nearest-surface signed deviation
  -> GD&T primitive fitting
  -> tolerance evaluation
  -> uncertainty flags

Persist
  -> immutable scan artifact
  -> inspection status and metrics
  -> panorama and report data

Present/export
  -> colored 3D result
  -> JSON/CSV/PDF
  -> reconstructed mesh
```

### API contract goals

- Pydantic request and response schemas for every endpoint
- Versioned `/api/v1` routes
- Stable IDs for parts, scans, inspections, and reports
- Async-compatible file upload handling where applicable
- Explicit `job_id` and status for long-running reconstruction or hardware operations
- Consistent error shape:

```json
{
  "error": {
    "code": "REGISTRATION_FAILED",
    "message": "Fine registration did not converge.",
    "details": {}
  }
}
```

## 4. Implementation Phases

### Phase 0 - Foundation and baseline

Deliverables:

- Refactor configuration and app startup
- Add structured logging and API error handling
- Pin and document dependencies
- Add database migrations
- Add API schemas and typed service boundaries
- Add golden sample point clouds and CAD fixtures
- Remove random behavior from repeatable tests

Acceptance criteria:

- Clean setup from repository instructions
- One-command backend startup
- Health endpoint reports version, device, database, and storage status
- Existing unit tests pass and baseline metrology values are recorded

### Phase 1 - Metrology correctness

Deliverables:

- Preserve physical unit scale during CAD import
- Validate and orient normals
- Improve registration fallback and convergence reporting
- Fix signed deviation direction and nearest-surface semantics
- Replace sample approximations with robust GD&T calculations
- Calculate uncertainty and confidence alongside estimates
- Store alignment transforms and residual distributions

Acceptance criteria:

- Synthetic part fixtures pass known deviation thresholds
- Registration is repeatable across fixed random seeds
- Signed deviation test cases distinguish over-material and under-material
- Alignment failures are returned explicitly, not reported as valid passes
- GD&T calculations have independent reference/test fixtures

### Phase 2 - Persistent inspection domain

Deliverables:

- CAD catalog and active-reference state in persistent storage
- Immutable scan records
- Inspection history repository
- User and role models
- Report and export metadata
- File lifecycle management and cleanup policy

Acceptance criteria:

- Restarting the backend preserves CAD and inspection history
- Every inspection has a traceable part, scan, reference, tolerance, and timestamp
- Operator and engineer permissions are enforced at the API layer
- Database migrations run automatically and safely

### Phase 3 - Frontend modernization

Deliverables:

- Vite-based modular frontend or equivalent structure
- Central API client and typed response handling
- Operator-first pass/fail workspace
- Engineer workspace for warp, clipping, residuals, and alignment diagnostics
- Explicit offline/backend status
- Loading, retry, validation, and failure states
- Panorama and 3D-point synchronization
- Accessible controls and keyboard navigation

Acceptance criteria:

- Backend failure is visibly reported and no synthetic pass/fail result is shown
- Operator mode exposes no engineering-only controls
- Engineer mode contains diagnostics and raw values
- Upload, scan, export, history, OCR, and surface-diff workflows have automated browser coverage

### Phase 4 - Reporting and traceability

Deliverables:

- JSON and CSV export with full metrics
- PDF report with selected 3D snapshot and histograms
- Digital inspection report generation
- SPC trend views
- Report templates and signatures
- Inspection status lifecycle

Acceptance criteria:

- Exported files contain the reference, scan, threshold, alignment, and GD&T metadata
- PDF output is printable and deterministic
- CSV data is valid for external SPC tools
- Report generation is linked to a persisted inspection ID

### Phase 5 - Hardware readiness

Deliverables:

- Scanner interface with connect/capture/disconnect lifecycle
- Turntable interface
- Camera interface
- Calibration and capture session models
- Hardware configuration UI
- Line-laser conversion hook
- Async capture jobs and cancellation

Acceptance criteria:

- Sandbox adapter is a drop-in implementation of the hardware interface
- Hardware can be added without changing metrology or reporting code
- Capture failures preserve partial diagnostics
- All hardware operations are logged and unit-aware

### Phase 6 - Packaging and production hardening

Deliverables:

- Windows launcher and packaged application
- Bundled frontend assets
- Local CORS restrictions
- File-size and time limits
- Backup/restore procedure
- Log rotation
- Crash diagnostics
- Versioned migrations

Acceptance criteria:

- Clean installation and first startup
- Upgrade migration from existing SQLite database
- Restart recovery
- Documented backup and restore
- Packaged application can operate without external CDNs

## 5. Metrology and CAD Quality

### CAD import

- Support STL, OBJ, PLY, GLB, and GLTF as the primary documented formats
- Remove STEP/STP and IGES from the import success claims until reliable conversion support is implemented
- Reject empty, non-finite, degenerate, or unsupported meshes with actionable errors
- Detect mesh units from available metadata
- If units are missing, require Engineer confirmation before inspection
- If units contradict explicit metadata or produce implausible scale, reject the import
- Store the source unit, resolved unit, scale factor, and source hash
- Never silently rescale a physical CAD to visualization units
- Preserve the original source file and normalized copies
- Generate a sample surface at a configurable density
- Validate watertightness, manifold edges, orientation, and surface area

### Alignment

- Preserve the original coarse and fine alignment transformations
- Use deterministic RANSAC seeds
- Add configurable convergence criteria
- Return fitness, RMSE, correspondence ratio, transform, residual percentile, and status
- Reject implausibly low-fitness alignments before pass/fail evaluation
- Add ICP variants and outlier rejection options when measured by fixtures

### Signed deviation

- Normalize reference normals and verify orientation
- Compute deviation against the nearest reference surface using the reference normal
- Add bidirectional nearest-point checks for reliability
- Return sample point, reference point, normal, and deviation
- Use separate metrics for RMS, mean, absolute maximum, percentile, and tolerance coverage
- Do not compute pass/fail solely from percentage coverage

Suggested pass/fail policy:

- `PASS`: alignment is accepted, coverage meets the configured threshold, maximum deviation is within the absolute limit, and every required GD&T measurement passes
- `FAIL`: metrology is complete and at least one configured limit is exceeded
- `INCONCLUSIVE`: alignment, data coverage, units, feature selection, or primitive fitting is insufficient for a dependable verdict
- Preserve the exact thresholds and formulas used in the persisted inspection record
- Approval never overrides a low-quality alignment or inconclusive result

### GD&T

Replace broad estimates with fitted primitives:

- Flatness: principal plane fitting and robust RANSAC
- Diameter: circle/cylinder fits with confidence intervals
- Cylindricity: radial residual fitting around a fitted axis
- Concentricity: axis and centroid relationships
- Perpendicularity: fitted axis/plane relationship

Every primitive result should include:

- Fitted parameters
- Residual RMS and maximum
- Inlier percentage
- Input region or feature selection
- Tolerance value
- Pass/fail status

### Mesh reconstruction

- Use the latest aligned point cloud, not unrelated active-reference data
- Expose reconstruction depth and density cutoff
- Add validation for vertex/face counts and watertight output
- Return progress and a persistent artifact ID
- Test STL, OBJ, PLY, and GLB exports

## 6. Product, API, and Frontend Upgrade

### API cleanup

- Introduce Pydantic response models
- Replace unbounded in-memory CAD state with persisted active references
- Make the sandbox endpoint seedable
- Split OCR image upload and fallback behavior
- Add surface-diff upload validation
- Add pagination and filtering to history
- Add inspection/report endpoints
- Add `/api/v1/health`, `/api/v1/cads`, `/api/v1/scans`, and `/api/v1/inspections` routes
- Retain deprecated existing routes temporarily

### Operator mode

- Select or scan a part
- Run inspection
- View clear pass/fail
- View key tolerance values
- Print/report/export
- No raw internal alignment controls

### Engineer mode

- Warp/noise controls
- Cross-section clipping
- Coarse and fine alignment diagnostics
- Residual distribution
- Point probing
- GD&T feature fit values
- Comparison and threshold configuration
- Registration transform inspection

### Frontend reliability

- Remove CDN-only runtime dependencies from packaged builds
- Centralize API base URL and timeout handling
- Show backend and hardware state
- Preserve unsaved report state until export
- Provide cancellation and retry for expensive operations
- Escape all server values before HTML rendering
- Add loading/error/empty states for every panel

### Suggested state model

```text
Idle
  -> Preparing
  -> Acquiring
  -> Registering
  -> Measuring
  -> Complete

Complete | Failed | Cancelled
```

## 7. Roles, Security, and Traceability

### Roles

**Operator**

- Run approved scans
- View pass/fail and report values
- Export reports
- View recent history
- Cannot change calibration or tolerance policy
- Cannot delete inspections

**Engineer**

- Change alignment and simulation parameters
- Upload and qualify CAD references
- Configure tolerances and GD&T methods
- Reprocess inspections
- Review traceability and raw measurements
- Export engineering data

**Administrator**, only if required by deployment:

- Manage users and roles
- Manage storage and backups
- View audit logs

### Authentication

For local workstation use, implement **application login on a local session** as the initial default:

- Store only a salted password hash and role assignment
- Bind session cookies to localhost and restrict API bind address
- Lock access after repeated failed local-login attempts
- Require a signed-in user for all mutating and inspection-export operations
- Log role and identity on inspection creation, reprocessing, approval, rejection, export, and delete attempts

OS-account-derived sessions and enterprise SSO may be added later if deployment demand warrants them. Shared-workstation operation must support fast operator sign-out and an audit record for every inspection.

### Traceability

Each inspection record should store:

- Operator and engineer identities
- Timestamp and timezone
- Part ID and revision
- CAD source hash and normalized geometry hash
- Tolerance profile
- Scanner and application versions
- Alignment configuration
- Raw scan artifact location
- Alignment result and deviations
- Report hash and export identifiers
- Any reprocessing events

Persist audit events for create, reprocess, approve, reject, export, and delete attempts.

### Reprocessing policy

- Reprocessing creates a new derived inspection record rather than mutating the original
- Each record stores parent/derived relationship and configuration version
- The original scan and CAD references remain immutable
- The latest approved result is displayed as current without losing historical results
- Reprocessing does not alter a prior report, export, or audit event

## 8. Hardware-Readiness Architecture

This roadmap assumes sandbox hardware remains the only active hardware. The implementation should nevertheless isolate hardware behind adapters.

### Scanner adapter contract

```python
class ScannerAdapter(Protocol):
    def connect(self) -> None: ...
    def disconnect(self) -> None: ...
    def health(self) -> dict: ...
    def capture(self, session: CaptureSession) -> ScanArtifact: ...
```

### Planned physical components

- ESP32-S3 turntable and lighting controller
- Raspberry Pi capture agent
- Dual 650 nm line lasers
- RGB camera
- ChArUco or similar calibration target
- Camera intrinsic calibration
- Laser-plane calibration
- Turntable index synchronization

### Hardware integration phases

1. Define interfaces and configuration schema
2. Implement a sandbox adapter
3. Add simulated calibration and capture endpoints
4. Integrate turntable control
5. Integrate camera capture
6. Integrate line-laser extraction
7. Add multi-view registration
8. Add calibration drift checks

Until calibration and repeatability are verified, physical scans must be marked as experimental and excluded from qualified pass/fail results.

## 9. Testing and Acceptance Strategy

### Unit tests

- Point-cloud denoising
- Registration on known poses
- Signed deviation calculations
- Flatness, diameter, cylindricity, concentricity, and perpendicularity
- Mesh reconstruction and export
- OCR text classification
- Unit conversion
- Surface difference calculation

### Integration tests

- CAD upload and normalization
- Scan lifecycle
- Database migrations
- API response schemas
- History filtering
- Role authorization
- Report and artifact lifecycle
- Reconstructed mesh export

### Golden fixtures

Create committed test fixtures for:

- Perfectly aligned scan
- Translation-only misalignment
- Rotation-only misalignment
- Over-material defect
- Under-material defect
- Noisy surface
- Partial scan
- Degenerate or empty CAD
- Cylinder, plane, flange, bracket, and nut-like geometry

Fixture expectations must include:

- Known transform
- Known deviation field
- Known GD&T values
- Pass/fail result
- Tolerance boundaries

### Metrology regression tests

- Fixed seeds and repeatable random inputs
- Maximum transform error thresholds
- Fitness and RMSE thresholds
- Signed-deviation sign tests
- RMS, percentile, and coverage tests
- Export and JSON round-trip tests

### Browser tests

- Initial load and API health
- Operator scan workflow
- Engineer mode controls
- CAD upload
- 3D and panorama synchronization
- Point probing
- JSON/CSV export
- Print/PDF report
- OCR
- Surface diff
- Offline/API failure behavior
- Role visibility

### Performance gates

Record baseline and target values for:

- 25k-point inspection runtime
- 150k-point inspection runtime
- Mesh reconstruction runtime
- Memory usage
- Browser point rendering
- History query latency
- CAD import time

Before release, run the same benchmark on the intended Windows workstation and record:

- CPU, RAM, GPU, Windows/Open3D versions
- Median and 95th-percentile runtime
- Peak memory and disk usage
- Warm and cold-start behavior
- Minimum accepted response time for operator workflows
- Point counts and CAD complexity used in the benchmark

Do not invent a fixed hardware target before this benchmark exists. Release gates may use performance regression percentages until that baseline is established.

### Definition of done

A feature is complete when:

- Implementation is done
- Schema and documentation are updated
- Unit/integration tests pass
- Relevant UI test passes
- Telemetry and audit logging are present
- Edge cases are covered
- Export or report behavior is verified
- The feature is added to release notes

## 10. Deployment and Operations

### Local Windows deployment

- One-command setup for development
- Single packaged launcher for operators
- Bundled Python runtime or managed virtual environment
- Bundled frontend assets
- Automatic backend readiness check
- Desktop log location
- SQLite backup
- Migration status
- Application and schema version reporting

### Configuration

Move tuning values from frontend constants and endpoint defaults into a validated configuration file:

- Default tolerance
- Point-cloud voxel sizes
- RANSAC criteria
- ICP correspondence distance
- GD&T thresholds
- Export storage location
- Log level
- Role policy
- Hardware adapters

### Data storage

- SQLite database for local metadata
- Dedicated directories for CAD, scans, reports, exports, and logs
- Hash and artifact validation
- Retention policy
- Backup and restore utility
- Export operation requiring free-disk-space validation

### Diagnostics

- Structured application logs
- Inspection execution timing
- Registration diagnostics
- OCR and surface-diff status
- Hardware status
- Storage status
- Crash/report export

Log sensitive information cautiously; do not store raw credentials or unnecessary personal data.

### Migration and upgrade policy

- Migrations must be transactional and forward-versioned
- Capture a database backup before each upgrade
- Stop the application before schema migration
- Reject startup if migration fails; expose a visible repair/restore action
- Never rewrite historical inspection records during a migration
- Test upgrade and restore paths on a copy of the existing inspection database

## 11. Risk Register

| Risk | Impact | Mitigation |
|---|---|---|
| Incorrect measurement scale after CAD normalization | High: false inspection results | Preserve millimetres and source units; add golden unit fixtures |
| RANSAC/ICP failure treated as pass or fail | High | Add convergence, fitness, correspondence, and inconclusive statuses |
| Uploaded STEP/IGES support is not reliable | Medium | Restrict initial supported formats to STL/OBJ/PLY/GLB/GLTF |
| Browser and backend versions drift | Medium | Bundle assets and report compatible API versions |
| SQLite grows beyond local workstation capacity | Medium | Add artifact limits, retention, vacuuming, and repository abstraction |
| Synthetic frontend fallback hides backend failures | High | Remove plausible fallback from production workflows |
| GD&T estimates are approximate or wrong | High | Replace with explicit fitted primitives and independent fixtures |
| Optional OCR packages increase setup failures | Medium | Make OCR optional and provide validated fallback behavior |
| Local role control is bypassed by direct API use | High | Enforce authorization server-side |
| Packaging misses native Open3D dependencies | High | Test clean Windows builds and pin working runtime versions |
| Physical hardware integration changes metrology contracts | Medium | Integrate only through hardware adapters and calibration artifacts |

## 12. Delivery Backlog

### Must-have

- [ ] Typed API schemas and consistent errors
- [ ] Millimetre and unit handling
- [ ] Deterministic sandbox tests
- [ ] Registration diagnostics and inconclusive status
- [ ] Correct signed-deviation tests
- [ ] Robust GD&T primitive fitting
- [ ] Persistent CAD and inspection records
- [ ] Operator and engineer authorization
- [ ] Complete JSON/CSV/PDF report data
- [ ] Remove CDN dependencies from packaged frontend
- [ ] Remove synthetic production fallback
- [ ] Database migrations
- [ ] Clean Windows packaging
- [ ] Browser and API test suites

### Should-have

- [ ] Modular Vite frontend
- [ ] Reconstruction job progress and cancellation
- [ ] Report template/version support
- [ ] Surface-diff UI
- [ ] OCR live image upload UI
- [ ] Performance benchmarks
- [ ] Backup/restore utility
- [ ] Hardware adapter interfaces
- [ ] Camera and laser configuration UI

### Could-have

- [ ] STEP/STP native workflow
- [ ] Parametric STEP export
- [ ] Enterprise SSO
- [ ] Cloud synchronization
- [ ] PostgreSQL migration
- [ ] YOLO/PaddleOCR integration
- [ ] Multi-inspector collaboration

### Explicitly out of initial scope

- Qualified production metrology on uncalibrated physical hardware
- Cloud-hosted multi-tenant deployment
- Native STEP authoring and parametric export
- Machine-learning auto-ID requiring labeled production data
- Real-time multi-camera streaming
