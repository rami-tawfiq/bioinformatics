"""Inspection only: nothing here filters the signal. Thresholds are screening heuristics."""
import numpy as np
from scipy.signal import welch

def runs(mask):
    edges = np.flatnonzero(np.diff(np.r_[0, mask.astype(int), 0]))
    return list(zip(edges[::2], edges[1::2]))

def inspect_lead(x, fs, limit):
    bad = ~np.isfinite(x)
    good = np.where(bad, np.nanmedian(x) if (~bad).any() else 0, x)
    flat = np.zeros(len(x), bool)
    for a, b in runs(np.r_[False, np.abs(np.diff(good)) < 1e-6]):
        if b - a >= 0.5 * fs:
            flat[a:b] = True
    sat = np.zeros(len(x), bool)
    if limit:
        sat = (~bad) & ((good <= limit[0]) | (good >= limit[1]))
    clip = np.zeros(len(x), bool)
    if np.ptp(good) > 0:
        for a, b in runs((good == good.max()) | (good == good.min())):
            if b - a >= max(3, int(0.01 * fs)):
                clip[a:b] = True
    jumps = int((np.abs(np.diff(good)) > 1.5).sum())
    f, p = welch(good - good.mean(), fs, nperseg=min(len(good), int(4 * fs)))
    total = p[f >= 0].sum() or 1
    share = lambda lo, hi: round(float(100 * p[(f >= lo) & (f < hi)].sum() / total), 1)
    m = {"missing": int(bad.sum()), "saturated": int(sat.sum()), "clipped": int(clip.sum()),
         "flat_s": round(float(flat.sum() / fs), 2), "jumps": jumps,
         "peak_to_peak_mv": round(float(np.ptp(good)), 2), "baseline_%": share(0, 0.5),
         "mains50_%": share(49, 51), "mains60_%": share(59, 61), "muscle_%": share(65, fs / 2 + 1)}
    off = flat.mean() > 0.9 or np.ptp(good) < 0.05
    checks = [(off, "possible lead off"), (m["missing"], "missing samples"), (m["saturated"], "saturation"),
              (m["clipped"], "clipping"), (m["flat_s"], "flatline"), (jumps, "abrupt jumps"),
              (m["peak_to_peak_mv"] > 6, "unusual amplitude"), (m["baseline_%"] > 30, "baseline drift"),
              (max(m["mains50_%"], m["mains60_%"]) > 5, "mains interference"), (m["muscle_%"] > 5, "high-frequency noise")]
    flags = [name for hit, name in checks if hit]
    score = max(0, 100 - 12 * len(flags) - int(100 * (bad | flat | sat | clip).mean()) - (50 if off else 0))
    return {**m, "flags": flags, "score": score}, bad | sat | clip | flat

def inspect(sig, fs, names, limits):
    leads, masks = [], []
    for i, name in enumerate(names):
        report, mask = inspect_lead(sig[:, i], fs, limits[i])
        leads.append({"lead": name, **report})
        masks.append(mask)
    lead = {n.upper(): np.nan_to_num(sig[:, i]) for i, n in enumerate(names)}
    notes = []
    if {"I", "II", "III"} <= lead.keys():
        err = np.sqrt(np.mean((lead["I"] + lead["III"] - lead["II"]) ** 2))
        notes.append(f"Einthoven check (I + III = II): RMS error {err:.3f} mV" + (" - review leads" if err > 0.1 else " - consistent"))
    if "I" in lead:
        x = lead["I"] - np.median(lead["I"])
        if -x.min() > 1.5 * x.max():
            notes.append("Lead I is mainly negative: check for arm lead reversal (or true axis deviation)")
    return {"leads": leads, "notes": notes}, np.array(masks).T

def repair(sig, mask, fs, method, max_gap_ms):
    """Fill missing values so filters can run. Returns (copy, samples to hide in output)."""
    out, hide = sig.copy(), mask.copy()
    for i in range(sig.shape[1]):
        x, bad = out[:, i], ~np.isfinite(sig[:, i])
        if not bad.any():
            continue
        idx = np.arange(len(x))
        x[bad] = np.interp(idx[bad], idx[~bad], x[~bad]) if (~bad).any() else 0
        if method == "zero":
            x[bad] = 0
        for a, b in runs(bad):
            if method == "zero" or (method == "interpolate" and (b - a) * 1000 / fs <= max_gap_ms):
                hide[a:b, i] = False
    return out, hide
