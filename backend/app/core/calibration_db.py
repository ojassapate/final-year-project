import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional


DB_PATH = Path(__file__).resolve().parent.parent.parent / "inspection_history.db"


def init_calibration_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS calibration_profiles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                sensor_type TEXT NOT NULL,
                fixture_name TEXT NOT NULL,
                expected_dimension_mm REAL NOT NULL,
                measured_dimension_mm REAL NOT NULL,
                icp_fitness REAL NOT NULL,
                icp_rmse REAL NOT NULL,
                reprojection_error_px REAL NOT NULL,
                status TEXT NOT NULL,
                calibrated_at TEXT NOT NULL,
                active INTEGER NOT NULL DEFAULT 0
            )
            """
        )


def create_calibration_profile(profile: Dict[str, Any]) -> Dict[str, Any]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cursor = conn.execute(
            """
            INSERT INTO calibration_profiles (
                name, sensor_type, fixture_name, expected_dimension_mm,
                measured_dimension_mm, icp_fitness, icp_rmse,
                reprojection_error_px, status, calibrated_at, active
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (
                profile["name"],
                profile["sensor_type"],
                profile["fixture_name"],
                profile["expected_dimension_mm"],
                profile["measured_dimension_mm"],
                profile["icp_fitness"],
                profile["icp_rmse"],
                profile["reprojection_error_px"],
                profile["status"],
                profile["calibrated_at"],
            ),
        )
        row = conn.execute(
            "SELECT * FROM calibration_profiles WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        return dict(row)


def list_calibration_profiles() -> List[Dict[str, Any]]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM calibration_profiles ORDER BY id DESC"
        ).fetchall()
        return [dict(row) for row in rows]


def activate_calibration_profile(profile_id: int) -> Optional[Dict[str, Any]]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        profile = conn.execute(
            "SELECT * FROM calibration_profiles WHERE id = ?",
            (profile_id,),
        ).fetchone()
        if profile is None:
            return None

        conn.execute("UPDATE calibration_profiles SET active = 0")
        conn.execute(
            "UPDATE calibration_profiles SET active = 1 WHERE id = ?",
            (profile_id,),
        )
        updated = conn.execute(
            "SELECT * FROM calibration_profiles WHERE id = ?",
            (profile_id,),
        ).fetchone()
        return dict(updated)


def get_active_calibration_profile() -> Optional[Dict[str, Any]]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT * FROM calibration_profiles WHERE active = 1 ORDER BY id DESC LIMIT 1"
        ).fetchone()
        return dict(row) if row is not None else None


init_calibration_db()
