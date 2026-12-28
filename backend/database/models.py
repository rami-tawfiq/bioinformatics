"""Builds the record index at runtime from the dataset described in dataset.json."""
import ast
import hashlib
import json
import os
import sqlite3
import threading
import urllib.request
from contextlib import closing
from pathlib import Path

import pandas as pd

BACKEND = Path(__file__).resolve().parent.parent
TEXT = (BACKEND / "dataset.json").read_text(encoding="utf-8")
CONFIG = json.loads(TEXT)
CLASSES = CONFIG.get("classes", {})
BASE = f"https://physionet.org/files/{CONFIG['physionet_path']}"
# A changed dataset.json gives a new file name, so an old index is never reused.
DB = BACKEND / f"index_{hashlib.sha1(TEXT.encode()).hexdigest()[:8]}.db"
FIELDS = ["ecg_id", "patient_id", "age", "sex", "report", "scp_codes", "filename_hr", "filename_lr"]
_lock = threading.Lock()


def fetch(name):
    return urllib.request.urlopen(f"{BASE}/{name}", timeout=60)


def record_names(folder=""):
    """Read PhysioNet's RECORDS file, following any sub-folders it lists."""
    with fetch(folder + "RECORDS") as response:
        lines = response.read().decode("utf-8").split()
    names = []
    for line in lines:
        names += record_names(folder + line) if line.endswith("/") else [folder + line]
    return names


def superclasses(codes, mapping):
    try:
        found = {mapping.get(c) for c in ast.literal_eval(codes)}
    except (ValueError, SyntaxError, TypeError):
        found = set()
    return "," + ",".join(c for c in CLASSES if c in found) + ","


def load_table():
    if CONFIG.get("metadata_csv"):
        with fetch(CONFIG["metadata_csv"]) as response:
            source = pd.read_csv(response)
        columns = CONFIG["columns"]
        table = pd.DataFrame({f: source[columns[f]] if columns.get(f) else None for f in FIELDS},
                             index=source.index)
    else:
        table = pd.DataFrame({"filename_hr": record_names()}, columns=FIELDS)
    if table["ecg_id"].isna().all():
        table["ecg_id"] = range(1, len(table) + 1)

    mapping = {}
    if CONFIG.get("mapping_csv"):
        with fetch(CONFIG["mapping_csv"]) as response:
            found = pd.read_csv(response, index_col=0)
        mapping = found[CONFIG["mapping_column"]].dropna().to_dict()
    table["superclasses"] = [superclasses(c, mapping) for c in table["scp_codes"]]
    return table


def ensure_index():
    """Build the index once; later calls return immediately."""
    with _lock:
        if DB.exists():
            return
        table = load_table()
        part = DB.with_suffix(".part")
        part.unlink(missing_ok=True)
        with closing(sqlite3.connect(part)) as con:
            table.to_sql("records", con, index=False)
            con.execute("CREATE UNIQUE INDEX idx_id ON records(ecg_id)")
            con.commit()
        os.replace(part, DB)


def connect():
    ensure_index()
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    return con
