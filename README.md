# PTB-XL ECG viewer

Needs Python 3.11+ and Node.js 18+.

First time only: double-click `setup.bat` and wait for installation/build to finish. Later launches: double-click `run.bat` (it does not reinstall packages or rebuild the frontend). The launcher waits for the backend health endpoint before opening Firefox/browser, so it should not show the initial connection-refused page. In the browser, choose **PhysioNet — PTB-XL v1.0.3** and click **Connect and open dataset**. No dataset folder selection or full 3 GB download is required.

## Online data source

The application uses PhysioNet's public PTB-XL v1.0.3 files:
- Dataset page: https://physionet.org/content/ptb-xl/1.0.3/
- File server: https://physionet.org/files/ptb-xl/1.0.3/

The app downloads the dataset’s metadata and builds its SQLite index at runtime, the first time you connect. When you select an ECG record, WFDB retrieves that recording remotely from PhysioNet. A network connection is required.

To use another PhysioNet ECG dataset, edit `backend/dataset.json`. Set `metadata_csv` and `mapping_csv` to `null` if it has none; records are then listed from its `RECORDS` file.

This is remote WFDB/file-server access, not a dedicated PhysioNet REST API. The app exposes its own FastAPI endpoints locally.

## Data acquisition vs. analytics

For each selected ECG, the **Data acquisition & import details** panel reports recording/header properties separately from analytics: sampling frequency, ADC resolution, channel count and names, signal units, sample count, calculated recording duration, ADC gain/baseline, WFDB signal/header filenames, and source dataset/import tables. Values absent from the WFDB header are identified as not supplied rather than guessed.

## Pipeline

Original (never modified) → pre-filter inspection → gap handling → selected filters → post-filter quality check → analytics.

## Deployment note

For Vercel, deploy the frontend and host the FastAPI backend separately (for example, on a Python-capable hosting service). The local `run.bat` setup is for running the complete application on Windows. PhysioNet access is performed by the backend, not directly by the browser.

## Deploy on Render

1. Put the contents of this folder at the top of a GitHub repository (including `render.yaml`).
2. In Render, choose **New > Blueprint**, connect the repository and apply.
3. Wait for the build to finish, then open the `onrender.com` address Render shows.
