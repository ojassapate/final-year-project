import sqlite3
from pathlib import Path
from typing import List, Dict, Any

DB_PATH = Path(__file__).resolve().parent.parent.parent / "inspection_history.db"


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inspections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                part_name TEXT NOT NULL,
                status TEXT NOT NULL,
                rms_deviation_mm REAL NOT NULL,
                in_tolerance_pct REAL NOT NULL,
                flatness_mm REAL NOT NULL
            )
            """
        )


def log_inspection(
    timestamp: str,
    part_name: str,
    status: str,
    rms_deviation_mm: float,
    in_tolerance_pct: float,
    flatness_mm: float,
) -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO inspections (timestamp, part_name, status, rms_deviation_mm, in_tolerance_pct, flatness_mm)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (timestamp, part_name, status, rms_deviation_mm, in_tolerance_pct, flatness_mm),
        )


def get_recent_inspections(limit: int = 10) -> List[Dict[str, Any]]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM inspections ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(r) for r in rows]


init_db()
