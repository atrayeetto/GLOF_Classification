"""
predict.py
One-stop API that:
1. Computes lake surface area from Sentinel-2 NDWI
2. Computes DEM statistics from Copernicus DEM
3. Feeds both into a trained Random-Forest model
4. Returns area, DEM stats, and prediction JSON

POST /predict  with JSON body: {"lat": <lat>, "lon": <lon>}
"""

from flask import Flask, request, jsonify
from datetime import date, timedelta
import numpy as np
import tempfile, os, json, warnings, joblib
from flask_cors import CORS
import traceback

# Sentinel Hub
from sentinelhub import SHConfig, SentinelHubRequest, BBox, CRS

S2_CFG = SHConfig()
S2_CFG.instance_id      = "a9da31aa-3323-4474-b107-b82189f59d60"   # ← your creds
S2_CFG.sh_client_id     = "6b3c643b-b934-4748-9769-f2b62e27fbd8"
S2_CFG.sh_client_secret = "vNHD4RbnJ5GyzGsAPLqHbTakayVpR01c"

NDWI_EVALSCRIPT = """
//VERSION=3
function setup(){return{input:["B03","B08"],output:{bands:1}};}
function evaluatePixel(s){return[(s.B03-s.B08)/(s.B03+s.B08)];}
"""

# Planetary-Computer DEM stuff
from pystac_client import Client
import planetary_computer, stackstac, rioxarray, rasterio

CATALOG = Client.open("https://planetarycomputer.microsoft.com/api/stac/v1")

# Load your model
MODEL_PATH = "best_rf_model.pkl"
model = joblib.load(MODEL_PATH)

app = Flask(__name__)
CORS(app) 

def get_lake_area_km2(lat: float, lon: float, delta_deg: float = 0.045) -> float:
    bbox = BBox([lon-delta_deg, lat-delta_deg, lon+delta_deg, lat+delta_deg], crs=CRS.WGS84)
    end = date.today()
    start = end - timedelta(days=3)
    req = SentinelHubRequest(
        evalscript=NDWI_EVALSCRIPT,
        input_data=[{"type":"sentinel-2-l2a",
                     "time_interval":(start.isoformat(), end.isoformat())}],
        responses=[{"identifier":"default","format":{"type":"image/tiff"}}],
        bbox=bbox, size=(512,512), config=S2_CFG
    )
    ndwi = req.get_data()[0].squeeze()
    water = ndwi > 0.2
    pixel_area_m2 = 2.5*2.5
    lake_area_km2 = np.sum(water) * pixel_area_m2 / 1e6
    return lake_area_km2

def download_dem(lat: float, lon: float, buffer_deg: float = 0.045) -> str|None:
    min_lon, min_lat, max_lon, max_lat = (
        lon-buffer_deg, lat-buffer_deg, lon+buffer_deg, lat+buffer_deg
    )
    search = CATALOG.search(
        collections=["cop-dem-glo-30"],
        bbox=[min_lon, min_lat, max_lon, max_lat], limit=1
    )
    items = list(search.items())
    if not items:
        return None
    dem_item = planetary_computer.sign(items[0])
    da = stackstac.stack([dem_item], assets=["data"],
                         bounds=(min_lon,min_lat,max_lon,max_lat), epsg=4326).squeeze()
    da = da.rio.write_crs("EPSG:4326")
    tmp_path = os.path.join(tempfile.gettempdir(), "dem.tif")
    da.rio.to_raster(tmp_path)
    return tmp_path

def dem_statistics(dem_path: str) -> dict|None:
    with rasterio.open(dem_path) as src:
        elev = src.read(1)
        transform = src.transform
        nodata = src.nodata
    elev = np.where(elev==nodata, np.nan, elev)
    if np.all(np.isnan(elev)):
        return None
    x_res, y_res = transform[0], -transform[4]
    gy, gx = np.gradient(elev, y_res, x_res)
    slope_deg = np.degrees(np.arctan(np.sqrt(np.maximum(gx**2+gy**2,0))))
    stats = {
        "mean_slope_deg": round(float(np.nanmean(slope_deg)),2),
        "elevation_diff_m": round(float(np.nanmax(elev)-np.nanmin(elev)),2),
        "zmin_m": round(float(np.nanmin(elev)),2),
        "zmax_m": round(float(np.nanmax(elev)),2),
        "zmean_m": round(float(np.nanmean(elev)),2),
    }
    return stats

def make_features(area_km2: float, dem_stats: dict) -> np.ndarray:
    return np.array([[
        area_km2,
        dem_stats["mean_slope_deg"],
        dem_stats["elevation_diff_m"],
        dem_stats["zmin_m"],
        dem_stats["zmax_m"],
        dem_stats["zmean_m"]
    ]])

@app.route("/predict", methods=["POST"])
def predict_endpoint():
    try:
        lat = float(request.json.get("lat", None))
        lon = float(request.json.get("lon", None))
    except (TypeError, ValueError):
        return jsonify({"error": "Supply numeric lat & lon"}), 400

    # 1) lake area
    try:
        area_km2 = get_lake_area_km2(lat, lon)
    except Exception as e:
        return jsonify({"error": f"NDWI area calc failed: {e}"}), 500

    # 2) DEM stats
    dem_path = download_dem(lat, lon)
    if dem_path is None:
        return jsonify({"error": "DEM not found for location"}), 404
    stats = dem_statistics(dem_path)
    if stats is None:
        return jsonify({"error": "DEM contains only NaNs"}), 500

    # 3) prediction
    X = make_features(area_km2, stats)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        pred = model.predict(X)[0]

    # 4) response - convert all numpy types to native Python types
    response = {
        "latitude": float(lat),
        "longitude": float(lon),
        "lake_area_km2": round(float(area_km2), 4),
        "dem_stats": {k: float(v) for k, v in stats.items()},
        "prediction": int(pred)
    }
    return jsonify(response)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
