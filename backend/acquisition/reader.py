import wfdb

from database.models import BASE, CONFIG


def read(info):
    root = f"physionet://{CONFIG['physionet_path']}"
    rel = info["filename_hr"]
    try:
        rec = wfdb.rdrecord(f"{root}/{rel}")
    except Exception:
        if not info.get("filename_lr"):
            raise
        rel = info["filename_lr"]
        rec = wfdb.rdrecord(f"{root}/{rel}")
    meta = {"sampling_frequency_hz": float(rec.fs), "sample_count": int(rec.sig_len),
            "duration_seconds": rec.sig_len / rec.fs, "channel_count": rec.n_sig,
            "channels": rec.sig_name, "signal_units": rec.units, "adc_resolution_bits": rec.adc_res,
            "adc_gain": rec.adc_gain, "baseline": rec.baseline, "wfdb_signal_file": rel,
            "header_file": rel + ".hea", "format": "WFDB record (.hea header + signal data file)",
            "dataset_folder": BASE, "metadata_file": CONFIG.get("metadata_csv") or "RECORDS",
            "diagnostic_mapping_file": CONFIG.get("mapping_csv")}
    return rec, meta


def limits(rec):
    """Physical (low, high) ADC limits per channel; None if the header lacks them."""
    out = []
    for res, gain, base, zero in zip(rec.adc_res, rec.adc_gain, rec.baseline, rec.adc_zero):
        if not res or not gain:
            out.append(None)
            continue
        half = 2 ** (res - 1)
        out.append(((zero - half + 1 - base) / gain, (zero + half - 1 - base) / gain))
    return out
