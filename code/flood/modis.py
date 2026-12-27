"""Monsoon surface water from MODIS 8-day reflectance (MOD09A1) on a 0.01 degree grid.
Water test follows the NASA MODIS flood product: (b02+135)/(b01+10811) < 0.7, b01 < 2027, b07 < 675
(scaled reflectance). Cloud and cloud-shadow pixels are ignored.
Usage: python modis.py 2022 [2010 ...]"""
import json, sys, time, pathlib, concurrent.futures as cf
import numpy as np, requests, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin

W, S, E, N = 66.8, 24.0, 71.8, 30.0
RES = 0.01
WIDTH, HEIGHT = round((E - W) / RES), round((N - S) / RES)
GRID = from_origin(W, N, RES, RES)
OUT = pathlib.Path(__file__).parent / 'cache'; OUT.mkdir(exist_ok=True)
STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1/search'
BASE_DOY = (113, 129, 145)                       # late April to early June
FLOOD_DOY = (217, 225, 233, 241, 249, 257, 265)  # early August to late September
ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='5', GDAL_HTTP_RETRY_DELAY='2',
           GDAL_HTTP_TIMEOUT='60')

_signed = {}
def signed(href):
    """One read-only token per storage container, renewed every 25 minutes."""
    key = href.split('?')[0].rsplit('/', 5)[0]
    if key not in _signed or time.time() - _signed[key][1] > 1500:
        u = requests.get('https://planetarycomputer.microsoft.com/api/sas/v1/sign', params={'href': href}, timeout=60).json()['href']
        _signed[key] = (u.split('?', 1)[1], time.time())
    return href + '?' + _signed[key][0]

def items(year, doy):
    day = f'A{year}{doy:03d}'
    start = time.strftime('%Y-%m-%d', time.strptime(f'{year} {doy}', '%Y %j'))
    r = requests.post(STAC, json={'collections': ['modis-09A1-061'], 'bbox': [W, S, E, N], 'datetime': f'{start}/{start}', 'limit': 100}, timeout=90).json()
    found = [f for f in r['features'] if f['id'].startswith(f'MOD09A1.{day}') and f['id'].split('.')[2] in ('h23v06', 'h24v06')]
    return found or [f for f in r['features'] if f['id'].startswith(f'MYD09A1.{day}') and f['id'].split('.')[2] in ('h23v06', 'h24v06')]

def read(href):
    with rasterio.Env(**ENV), rasterio.open(signed(href)) as src:
        with WarpedVRT(src, crs='EPSG:4326', transform=GRID, width=WIDTH, height=HEIGHT, resampling=Resampling.nearest) as v:
            a = v.read(1)
            return a, a != (src.nodata if src.nodata is not None else 0)

def composite(year, doy):
    """Return 1 = water, 0 = clear land, 255 = cloud or no data."""
    path = OUT / f'{year}_{doy}.npy'
    if path.exists():
        return np.load(path)
    out = np.full((HEIGHT, WIDTH), 255, np.uint8)
    for it in items(year, doy):
        bands = {}
        for k in ('sur_refl_b01', 'sur_refl_b02', 'sur_refl_b07', 'sur_refl_state_500m'):
            bands[k] = read(it['assets'][k]['href'])
        b1, ok1 = bands['sur_refl_b01']; b2, ok2 = bands['sur_refl_b02']; b7, ok7 = bands['sur_refl_b07']
        state, _ = bands['sur_refl_state_500m']
        b1 = b1.astype(np.float32); b2 = b2.astype(np.float32)
        cloud = (state & 0b11 == 1) | (state & 0b100 != 0)
        valid = ok1 & ok2 & ok7 & (b1 > -100) & (b2 > -100) & (b7 > -100) & ~cloud
        water = valid & ((b2 + 135) / (b1 + 10811) < 0.7) & (b1 < 2027) & (b7 < 675)
        out[valid] = 0
        out[water] = 1
    np.save(path, out)
    return out

if __name__ == '__main__':
    jobs = [(int(y), d) for y in sys.argv[1:] for d in BASE_DOY + FLOOD_DOY]
    with cf.ThreadPoolExecutor(14) as ex:
        futs = {ex.submit(composite, *j): j for j in jobs}
        for f in cf.as_completed(futs):
            y, d = futs[f]
            try:
                a = f.result(); print(y, d, 'water', int((a == 1).sum()), 'clear', int((a != 255).sum()), flush=True)
            except Exception as ex_:
                print(y, d, 'FAIL', type(ex_).__name__, str(ex_)[:120], flush=True)
