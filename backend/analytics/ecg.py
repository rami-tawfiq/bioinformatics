import numpy as np


def analyse(x, fs, names):
    peaks = []
    try:
        import neurokit2 as nk
        ii = x[:, [n.upper() for n in names].index("II")]
        _, found = nk.ecg_peaks(nk.ecg_clean(ii, sampling_rate=fs), sampling_rate=fs)
        peaks = [int(p) for p in found["ECG_R_Peaks"]]
    except Exception as err:
        print("R-peak detection failed:", err)
    rr = np.diff(peaks) / fs
    return {"peaks": peaks, "heart_rate": round(float(np.mean(60 / rr)), 1) if len(rr) else None,
            "rr": round(float(np.mean(rr)), 3) if len(rr) else None,
            "sdnn": round(float(np.std(rr, ddof=1) * 1000), 1) if len(rr) > 1 else None}
