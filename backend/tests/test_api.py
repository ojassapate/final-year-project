import asyncio
import io
import unittest
from fastapi import HTTPException, UploadFile
from app.main import health_check, upload_reference_cad, run_sandbox_scan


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


if __name__ == "__main__":
    unittest.main()
