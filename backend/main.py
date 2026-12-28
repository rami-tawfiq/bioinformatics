import ast
from contextlib import closing
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from acquisition import reader
from analytics.ecg import analyse
from database.models import CLASSES, CONFIG, connect
from filtering import filters
from preprocessing import quality

ROOT = Path(__file__).resolve().parent.parent


app = FastAPI(title=f"{CONFIG['name']} viewer")


class Source(BaseModel):
    source: str = "physionet"


def open_index():
    try:
        return connect()
    except Exception as err:
        raise HTTPException(503, f"Could not load the dataset metadata from PhysioNet: {err}")


@app.post("/api/source")
def choose_source(selection: Source):
    if selection.source != "physionet":
        raise HTTPException(400, "Only the PhysioNet source is configured.")
    with closing(open_index()) as con:
        total = con.execute("SELECT COUNT(*) FROM records").fetchone()[0]
    return {"source": "physionet", "records_indexed": total}


@app.get("/api/dataset")
def dataset():
    return {"name": CONFIG["name"], "version": CONFIG["version"],
            "path": CONFIG["physionet_path"], "classes": CLASSES}


def get_row(ecg_id):
    with closing(open_index()) as con:
        row = con.execute("SELECT * FROM records WHERE ecg_id=?", (ecg_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Record not found")
    return dict(row)


@app.get("/api/stats")
def stats():
    with closing(open_index()) as con:
        total = con.execute("SELECT COUNT(*) FROM records").fetchone()[0]
        counts = {c: con.execute("SELECT COUNT(*) FROM records WHERE superclasses LIKE ?",
                                 (f"%,{c},%",)).fetchone()[0] for c in CLASSES}
    return {"total": total, "counts": counts}


@app.get("/api/records")
def records(page: int = 1, superclass: str = "", q: str = ""):
    where, args = ["1=1"], []
    if superclass:
        where.append("superclasses LIKE ?")
        args.append(f"%,{superclass},%")
    if q.strip().isdigit():
        where.append("ecg_id = ?")
        args.append(int(q))
    sql = " AND ".join(where)
    with closing(open_index()) as con:
        total = con.execute(f"SELECT COUNT(*) FROM records WHERE {sql}", args).fetchone()[0]
        rows = con.execute(
            f"SELECT ecg_id, age, sex, superclasses FROM records WHERE {sql} "
            "ORDER BY ecg_id LIMIT 25 OFFSET ?", args + [(max(page, 1) - 1) * 25]).fetchall()
    return {"total": total, "items": [dict(r) for r in rows]}


class Selected(BaseModel):
    id: str
    params: dict[str, float] = {}


class Config(BaseModel):
    repair: str = "interpolate"  # interpolate | zero | mask
    max_gap_ms: float = 40
    filters: list[Selected] = []


@app.get("/api/filters")
def catalog():
    return [{"id": k, "name": n, "params": p} for k, (n, p) in filters.CATALOG.items()]


def values(x, hide):
    return [[None if h else round(float(v), 3) if np.isfinite(v) else None for v, h in zip(x[:, i], hide[:, i])]
            for i in range(x.shape[1])]


@app.post("/api/records/{ecg_id}/process")
def process(ecg_id: int, config: Config):
    info = get_row(ecg_id)
    try:
        rec, meta = reader.read(info)
    except FileNotFoundError:
        raise HTTPException(404, "Signal files not found for this record")
    if any(f.id not in filters.CATALOG for f in config.filters):
        raise HTTPException(400, "Unknown filter")
    raw, fs, names = rec.p_signal, rec.fs, rec.sig_name
    report, mask = quality.inspect(raw, fs, names, reader.limits(rec))
    fixed, hide = quality.repair(raw, mask, fs, config.repair, config.max_gap_ms)
    out, status = filters.run(fixed, [f.model_dump() for f in config.filters], fs)
    after, _ = quality.inspect(out, fs, names, [None] * len(names))
    return {**info, "labels": ast.literal_eval(info["scp_codes"] or "{}"), "fs": fs, "leads": names,
            "acquisition": meta, "quality": report, "quality_after": after, "filtering": status,
            "original": values(raw, ~np.isfinite(raw)), "signal": values(out, hide),
            **analyse(out, fs, names)}


DIST = ROOT / "frontend" / "dist"
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True))
