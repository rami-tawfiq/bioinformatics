import numpy as np, pywt
from scipy import signal as s
from scipy.ndimage import median_filter, uniform_filter1d

BAND = {"low_hz": 0.5, "high_hz": 40, "order": 4}
CATALOG = {
    "butter": ("Butterworth band-pass", BAND), "cheby1": ("Chebyshev I band-pass", {**BAND, "ripple_db": 0.5}),
    "cheby2": ("Chebyshev II band-pass", {**BAND, "atten_db": 30}),
    "ellip": ("Elliptic band-pass", {**BAND, "ripple_db": 0.5, "atten_db": 40}),
    "bessel": ("Bessel band-pass", BAND), "fir": ("FIR band-pass (Hamming)", {"low_hz": 0.5, "high_hz": 40, "taps": 501}),
    "highpass": ("Butterworth high-pass", {"cut_hz": 0.5, "order": 4}),
    "lowpass": ("Butterworth low-pass", {"cut_hz": 100, "order": 4}),
    "notch50": ("Notch 50 Hz", {"q": 30}), "notch60": ("Notch 60 Hz", {"q": 30}),
    "median": ("Median baseline removal", {"window_ms": 600}), "movavg": ("Moving average", {"window_ms": 20}),
    "savgol": ("Savitzky-Golay", {"window_ms": 30, "polyorder": 3}), "wavelet": ("Wavelet denoising (db4)", {"level": 4}),
}
ORDER = ["median", "highpass", "butter", "cheby1", "cheby2", "ellip", "bessel", "fir", "lowpass",
         "notch50", "notch60", "wavelet", "savgol", "movavg"]

def design(kind, p, fs):
    """Second-order sections or FIR taps for linear filters, else None."""
    if kind.startswith("notch"):
        return "sos", s.tf2sos(*s.iirnotch(float(kind[5:]), p["q"], fs))
    if kind == "fir":
        return "fir", s.firwin(int(p["taps"]) | 1, [p["low_hz"], p["high_hz"]], pass_zero=False, fs=fs)
    if kind in ("highpass", "lowpass"):
        return "sos", s.butter(int(p["order"]), p["cut_hz"], kind, fs=fs, output="sos")
    if kind in ("butter", "cheby1", "cheby2", "ellip", "bessel"):
        extra = {"cheby1": {"rp": p.get("ripple_db")}, "cheby2": {"rs": p.get("atten_db")},
                 "ellip": {"rp": p.get("ripple_db"), "rs": p.get("atten_db")}}.get(kind, {})
        return "sos", s.iirfilter(int(p["order"]), [p["low_hz"], p["high_hz"]], btype="bandpass",
                                  ftype=kind, fs=fs, output="sos", **extra)
    return None

def apply(x, kind, p, fs):
    d = design(kind, p, fs)
    if d:
        return s.sosfiltfilt(d[1], x, axis=0) if d[0] == "sos" else s.filtfilt(d[1], 1, x, axis=0)
    if kind == "wavelet":
        c = pywt.wavedec(x, "db4", level=int(p["level"]), axis=0)
        thr = np.median(np.abs(c[-1]), axis=0) / 0.6745 * np.sqrt(2 * np.log(len(x)))
        c[1:] = [np.sign(d) * np.maximum(np.abs(d) - thr, 0) for d in c[1:]]
        return pywt.waverec(c, "db4", axis=0)[: len(x)]
    n = max(3, int(p["window_ms"] * fs / 1000)) | 1
    if kind == "median":
        return x - median_filter(x, size=(n, 1))
    if kind == "movavg":
        return uniform_filter1d(x, n, axis=0)
    return s.savgol_filter(x, n, int(p["polyorder"]), axis=0)

def run(x, selected, fs):
    log, freqs = [], np.linspace(0, fs / 2, 2001)
    gain = np.ones_like(freqs)
    chosen = sorted(selected, key=lambda f: ORDER.index(f["id"]))
    for f in chosen:
        kind, name = f["id"], CATALOG[f["id"]][0]
        p = {**CATALOG[kind][1], **f.get("params", {})}
        try:
            x = apply(x, kind, p, fs)
            d = design(kind, p, fs)
            taps = None
            if d:
                h = (s.sosfreqz(d[1], freqs, fs=fs) if d[0] == "sos" else s.freqz(d[1], 1, freqs, fs=fs))[1]
                gain *= np.abs(h) ** 2  # forward + backward pass
                taps = len(d[1]) if d[0] == "fir" else None
            log.append({"name": name, "params": p, "applied": True, "taps": taps, "linear": bool(d)})
        except Exception as err:
            log.append({"name": name, "params": p, "applied": False, "error": str(err)})
    keep = gain >= 0.707
    edges = np.flatnonzero(np.diff(np.r_[0, keep.astype(int), 0]))
    spans = lambda pairs: [f"{freqs[a]:.2f}-{freqs[b - 1]:.2f} Hz" for a, b in pairs]
    cut = np.flatnonzero(np.diff(np.r_[0, (~keep).astype(int), 0]))
    return x, {"log": log, "passed": spans(zip(edges[::2], edges[1::2])), "rejected": spans(zip(cut[::2], cut[1::2])),
               "response": np.round(np.maximum(20 * np.log10(gain + 1e-12), -60), 1).tolist()}
