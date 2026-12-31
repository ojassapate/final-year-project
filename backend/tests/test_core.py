import unittest
from app.hardware.sandbox import generate_sandbox_cad_and_scan
from app.metrology.icp_engine import denoise_point_cloud, run_icp_comparison
from app.vision.ocr_engine import classify_text_semantic


class TestCVCadInspector(unittest.TestCase):
    def test_denoise_reduces_or_preserves_points(self):
        _, scan_pcd = generate_sandbox_cad_and_scan(num_points=1000)
        clean, removed = denoise_point_cloud(scan_pcd, voxel_size=0.05)
        self.assertGreater(len(clean.points), 0)
        self.assertGreaterEqual(removed, 0)

    def test_icp_comparison_metrics(self):
        ref_pcd, scan_pcd = generate_sandbox_cad_and_scan(
            noise_std=0.02, warp_amplitude=0.05, num_points=1500
        )
        res = run_icp_comparison(ref_pcd, scan_pcd, tolerance_mm=0.20)
        self.assertIn(res["status"], ("PASS", "FAIL"))
        self.assertGreater(res["fitness"], 0.5)
        self.assertIn("flatness_mm", res)

    def test_ocr_semantic_classification(self):
        self.assertEqual(classify_text_semantic("PN-1234-A"), "Part Number")
        self.assertEqual(classify_text_semantic("SN-2026-99"), "Serial Number")
        self.assertEqual(classify_text_semantic("LOT-B12"), "Batch / Lot Code")
        self.assertEqual(classify_text_semantic("45 Nm"), "Torque / Spec Marking")


if __name__ == "__main__":
    unittest.main()
