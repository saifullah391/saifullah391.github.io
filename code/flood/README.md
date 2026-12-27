# Flood mapping, Sindh and southern Punjab

1. `pip install rasterio numpy pillow requests`
2. Download the WorldPop 2020 1 km UN-adjusted grid for Pakistan as `pop.tif` beside the scripts.
3. `python modis.py 2000 ... 2024 2026` (monsoon water per 8-day composite; also 2022 days 185-281 for the animation)
4. `python extra.py` (population and land cover grids), `python radar.py` (2025, Sentinel-1)
5. Save river flow peaks as `flow.json` (Open-Meteo flood API, GloFAS), then `python analyse.py <site folder>`
