# 🌊 GLOF Risk Assessment System

This project presents an end-to-end pipeline to assess the **risk of Glacial Lake Outburst Floods (GLOFs)** using geospatial data and machine learning. It integrates **Sentinel-2 satellite imagery**, **Copernicus DEM**, and a trained **Random Forest classifier** to provide insights into lake stability and potential flood hazards.

## 📌 Features

- 🗺️ **Interactive Leaflet Map**: Select coordinates or enter manually.
- 🛰️ **NDWI-based Lake Detection**: Calculates lake surface area using Sentinel-2 bands (B03, B08).
- 🏔️ **DEM Analysis**: Extracts terrain features such as slope, elevation difference, and elevation stats using Copernicus GLO-30.
- 🧠 **Machine Learning**: Predicts GLOF risk (High/Low) using a trained Random Forest model.
- 📦 **JSON API**: Flask backend with `/predict` POST endpoint.
- 🔐 **CORS-enabled**: Ready for frontend-backend integration.

## 🔧 Technologies Used

- **Frontend**: JavaScript, Leaflet.js, HTML, CSS
- **Backend**: Flask (Python), Flask-CORS
- **Data**: Sentinel Hub (NDWI), Planetary Computer (Copernicus DEM)
- **Model**: Scikit-learn Random Forest
- **Libraries**: `numpy`, `rasterio`, `rioxarray`, `joblib`, `stackstac`, `pystac-client`, `sentinelhub`

## 🚀 How It Works

1. User selects a point on the map or enters lat/lon.
2. Backend fetches:
   - **NDWI raster** (Sentinel-2) → estimates lake surface area.
   - **DEM raster** (Copernicus GLO-30) → extracts terrain stats.
3. Features are passed to a **Random Forest model** trained on historical lake data.
4. Returns JSON with:
   - Predicted GLOF Risk (`High` / `Low`)
   - Probability (custom logic)
   - Lake area (km²)
   - Elevation range and slope
5. Frontend visualizes results with risk classification and analysis circle.

## 🛠️ Setup Instructions

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/glof-risk-assessment.git
cd glof-risk-assessment
