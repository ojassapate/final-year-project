import asyncio
import io
import unittest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from app.main import (
    CalibrationProfileCreate,
    ManualAlignRequest,
    activate_calibration,
    health_check,
    manual_three_point_align,
    app,
    save_calibration_profile,
    upload_reference_cad,
    run_sandbox_scan,
)


class TestCVCadApi(unittest.TestCase):
    def test_health_endpoint(self):
        body = health_check()
        self.assertEqual(body.get("status"), "ok")
        self.assertIn("active_cad", body)

    def test_upload_cad_rejects_unsupported_extension(self):
        fake = UploadFile(filename="part.txt", file=io.BytesIO(b"not a cad file"))
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(upload_reference_cad(fake))
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("Unsupported format", ctx.exception.detail)

    def test_sandbox_scan_endpoint(self):
        body = run_sandbox_scan(
            tolerance_mm=0.15,
            warp_amplitude=0.18,
            noise_std=0.012,
            part_name="Sandbox_Test",
        )
        self.assertIn("rms_deviation_mm", body)
        self.assertIn("status", body)
        self.assertIn("points", body)

    def test_calibration_profile_passes_validation(self):
        payload = CalibrationProfileCreate(
            name="Test Profile",
            sensor_type="3D Scanner",
            fixture_name="Gauge Block",
            expected_dimension_mm=100.0,
            measured_dimension_mm=100.1,
            icp_fitness=0.995,
            icp_rmse=0.08,
            reprojection_error_px=0.35,
        )
        profile = save_calibration_profile(payload)
        self.assertEqual(profile["status"], "PASS")
        activated = activate_calibration(profile["id"])
        self.assertEqual(activated["active"], 1)

    def test_calibration_profile_fails_outside_limits(self):
        payload = CalibrationProfileCreate(
            name="Rejected Profile",
            sensor_type="3D Scanner",
            fixture_name="Gauge Block",
            expected_dimension_mm=100.0,
            measured_dimension_mm=102.0,
            icp_fitness=0.80,
            icp_rmse=1.20,
            reprojection_error_px=2.0,
        )
        profile = save_calibration_profile(payload)
        self.assertEqual(profile["status"], "FAIL")
        with self.assertRaises(HTTPException) as ctx:
            activate_calibration(profile["id"])
        self.assertEqual(ctx.exception.status_code, 409)

    def test_http_sandbox_query_parameters_are_applied(self):
        client = TestClient(app)
        response = client.post(
            "/api/scan/sandbox",
            params={"tolerance_mm": 0.42, "warp_amplitude": 0.25, "noise_std": 0.01},
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["tolerance_mm"], 0.42)

    def test_manual_alignment_rejects_malformed_points(self):
        with self.assertRaises(HTTPException) as ctx:
            manual_three_point_align(
                ManualAlignRequest(
                    src_pts=[[0.0, 0.0]],
                    tgt_pts=[[0.0, 0.0]],
                )
            )
        self.assertEqual(ctx.exception.status_code, 400)

    def test_manual_alignment_accepts_matching_3d_points(self):
        result = manual_three_point_align(
            ManualAlignRequest(
                src_pts=[[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
                tgt_pts=[[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
            )
        )
        self.assertEqual(len(result["transform_4x4"]), 4)

    def test_vision_rejects_oversized_image(self):
        client = TestClient(app)
        fake = (b"x" * (20 * 1024 * 1024 + 1))
        response = client.post(
            "/api/vision/ocr",
            files={"file": ("large.bin", fake, "application/octet-stream")},
        )
        self.assertIn(response.status_code, (400, 413, 415))


if __name__ == "__main__":
    unittest.main()
