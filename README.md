# Groundwise AI · Stony Athi groundwater platform

Flask web app (`app.py`) for the Stony Athi River Sub-Catchment groundwater potential study (1995–2035), ready for Vercel.

## Features
- **Interactive map** (`/explore`): 38 layers from Objectives 1–3 (73 epoch images), epoch switcher and animation, a synced four-epoch compare view, basemaps, and overlays for the boundary, streams, lineaments and boreholes. Live coordinates show in WGS 84 and Arc 1960 / UTM 37S.
- **Click any point**: zones, probabilities, land cover, factor values, trend charts, and the nearest borehole. The **PDF report** for a point of interest runs to several pages, with maps, charts and full tables.
- **Results pages** (`/objectives/obj1|obj2|obj3|combined`): every map (28), graph (25), figure and table (25) from the study, plus live charts.
- **Map studio** (`/editor`): a GIS-style layout composer with single, two-panel or 2×2 epoch layouts. It has full UTM coordinates, a north arrow, scale bar and editable legend, and you can add text, symbols and overlays. Export PNG at 150, 300 or 600 dpi (DPI is written into the file). Maps can be saved to the user's account.
- **Access control**:
  - Guests can view everything but get limited point data.
  - Downloads, the studio export, full point data and PDFs need an approved request (name, email, institution, WhatsApp number, use case, purpose).
  - Sign-in uses an email OTP.
- **Hidden admin console** at `ADMIN_ROUTE` (email OTP, `ADMIN_EMAILS` only):
  - Approve or deny requests and choose exact scopes and expiry.
  - Take the site offline with a message.
  - View the activity log.
  - **Model lab**: download the model as portable JSON or scikit-learn .pkl, upload CSV/Excel borehole data, run checks, retrain with group-aware 70/15/15 × 10 splits, compare against the baseline, and activate a version only if it passes.

## Free-tier MongoDB housekeeping
- **Automatic deletion:** expired sign-in codes and abandoned tea prompts delete themselves, and activity logs auto-delete after 180 days (TTL indexes).
- **Indexes:** a unique index on `requests.email`, plus indexes for lists. They are created once and marked with `settings._id = indexes_v1`.
- **Pruning:** the app keeps the newest 10 model versions (the active one is never deleted), 20 uploads and 30 saved maps per user.
- **Connections:** a small pool (5) suited to serverless functions.

## Borehole data
Borehole records, map layers, overlays, related figures and tables are never shown or mentioned to visitors. Only the administrator can grant the `boreholes` scope to an approved user. It is not offered on the request form.

## Buy me tea
The footer credit carries a "☕ Buy me tea" link. It opens a popup where the visitor picks an amount and enters their number, and an M-Pesa STK prompt goes to their phone. The popup then shows waiting, success (with the receipt) or failure. Payment confirmation comes from the Daraja callback, with a status query as fallback. The console's Tea tab lists payments and the total. The button is turned on in the Site tab and stays hidden until all M-Pesa variables are set.

## Upload checks (model lab)
| Check | Fails the row or file when… |
|---|---|
| Required columns | `lon`, `lat`, `yield_m3h` are missing |
| Study area | The point lies outside the AOI polygon |
| Plausibility | Yield < 0 or > 100 m³/h, depth outside 0–1000 m, or year outside 1950–today (yields over 50 m³/h only get a warning) |
| Duplicates | Repeated in the file, or the same pixel and yield as the training data |
| Synthetic patterns | More than 50% of yields are identical, or more than 40% of points share one latitude |
| Size | Fewer than 10 valid rows |
| Training | Overfitting (train–test AUC gap > 0.15) or a weak model (test AUC < 0.60) blocks activation; test AUC > 0.95 is flagged |

Templates: `static/data/sample_boreholes.xlsx` and `sample_boreholes.csv`.

## Deploy on Vercel
1. Push this folder to a GitHub repo and import it in Vercel. `vercel.json` already routes static files to the CDN and everything else to `app.py`.
2. Add the variables from `.env.example` under Project → Settings → Environment Variables:
   - `SECRET_KEY` and `TOKEN_SECRET`: new random values.
   - `MONGODB_URI`.
   - `ADMIN_ROUTE`: long and secret.
   - `ADMIN_EMAILS`.
   - `SMTP_*`: a Gmail App Password.
3. In MongoDB Atlas → Network Access, allow `0.0.0.0/0` (Vercel IPs change).
4. Deploy, then open `https://<your-domain><ADMIN_ROUTE>` to sign in as administrator.

Local run: `pip install -r requirements.txt && python app.py`. Without `MONGODB_URI` it uses `local_db.json`, and emails print to the console.

## Data
- `data/point_grid.npz`: fast point lookup.
- `data/point_grid_180m.csv.gz`: the same values as CSV, all layers sampled every 6th 30 m pixel.
- `data/mlp_published.json`: the 10-model ensemble, exported exactly from scikit-learn.
- `data/training_base.csv`: the 241 boreholes.
- `protected/`: high-resolution files served only to approved users.
