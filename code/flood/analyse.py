"""Turn the cached composites into flood statistics, map layers and animation frames.
Usage: python analyse.py <site dir>"""
import json, math, sys, pathlib, time
import numpy as np, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from PIL import Image
from modis import W, S, E, N, RES, WIDTH, HEIGHT, GRID, OUT, BASE_DOY, FLOOD_DOY, composite

HERE = pathlib.Path(__file__).parent
SITE = pathlib.Path(sys.argv[1])
IMG = SITE / 'assets/img/flood'; IMG.mkdir(parents=True, exist_ok=True)
DATA = SITE / 'data/flood'; DATA.mkdir(parents=True, exist_ok=True)
YEARS = [*range(2000, 2025), 2026]                 # no 2025 composites in the archive
SPREAD_DOY = (185, 193, 201, 209, 217, 225, 233, 241, 249, 257, 265, 273, 281)

# Pakistan land only, from the population grid footprint
with rasterio.open(HERE / 'pop.tif') as src, WarpedVRT(src, crs='EPSG:4326', transform=GRID, width=WIDTH, height=HEIGHT, resampling=Resampling.nearest) as v:
    land = v.read(1) != src.nodata
pop, crop, built = (np.load(HERE / f'{n}.npy') for n in ('pop', 'crop', 'built'))
lat = N - (np.arange(HEIGHT) + .5) * RES
cell = ((RES * 111.32) ** 2 * np.cos(np.radians(lat)))[:, None] * np.ones((1, WIDTH))   # km2

def stack(year, doys):
    return np.stack([np.load(OUT / f'{year}_{d}.npy') for d in doys if (OUT / f'{year}_{d}.npy').exists()])

# permanent water: wet in the dry season in at least 30% of years
base_wet = {y: (stack(y, BASE_DOY) == 1).sum(0) >= 2 for y in YEARS}
permanent = np.mean([base_wet[y] for y in YEARS], axis=0) >= .3

def exposure(mask):
    return {'area': round(float(cell[mask].sum())), 'people': round(float(pop[mask].sum()), -3),
            'crop': round(float((cell * crop)[mask].sum())), 'built': round(float((cell * built)[mask].sum()))}

def mercator_png(rgba, path):
    """Resample rows to Web Mercator so the image lines up with the basemap."""
    y = lambda la: math.log(math.tan(math.pi / 4 + math.radians(la) / 2))
    ys = np.linspace(y(N), y(S), HEIGHT)
    la = np.degrees(2 * np.arctan(np.exp(ys)) - math.pi / 2)
    rows = np.clip(((N - la) / RES).astype(int), 0, HEIGHT - 1)
    Image.fromarray(rgba[rows], 'RGBA').save(path, optimize=True)

def layer(mask, color, path, extra=None):
    a = np.zeros((HEIGHT, WIDTH, 4), np.uint8)
    a[permanent & land] = (37, 99, 235, 200)
    if extra is not None:
        a[extra] = (125, 211, 252, 150)
    a[mask] = color
    mercator_png(a, path)

flood, annual = {}, []
for y in YEARS:
    s = stack(y, FLOOD_DOY)
    flood[y] = ((s == 1).sum(0) >= 2) & ~base_wet[y] & ~permanent & land
    clear = float(((s != 255).sum(0) >= 2)[land].mean())
    annual.append({'year': y, **exposure(flood[y]), 'clear': round(clear * 100), 'composites': len(s)})
    layer(flood[y], (34, 211, 238, 235), IMG / f'year-{y}.png')

# 2022 spreading: water seen in 8-day composites, keeping everything already reached
reached = np.zeros((HEIGHT, WIDTH), bool); prev = None; spread = []
for d in SPREAD_DOY:
    a = composite(2022, d)
    now = (a == 1) & ~base_wet[2022] & ~permanent & land
    seen_twice = now if prev is None else (now & prev)
    reached |= seen_twice; prev = now
    date = time.strftime('%d %b', time.strptime(f'2022 {d}', '%Y %j'))
    spread.append({'date': date, **exposure(reached), 'now': round(float(cell[now].sum()))})
    layer(now, (34, 211, 238, 235), IMG / f'spread-{len(spread) - 1:02d}.png', extra=reached & ~now)

# 2025 from radar (different sensor, not used in the frequency statistics)
radar = None
if (HERE / 's1_2025.npz').exists():
    z = np.load(HERE / 's1_2025.npz')
    m = (z['flood'] >= 2) & (z['base'] < 2) & ~permanent & land & (z['fseen'] > 0) & (z['bseen'] > 0)
    radar = {**exposure(m), 'covered': round(float(((z['fseen'] > 0) & (z['bseen'] > 0))[land].mean()) * 100)}
    layer(m, (232, 121, 249, 235), IMG / 'radar-2025.png')

# hazard: in how many of the mapped years did each cell flood?
count = np.sum([flood[y] for y in YEARS], axis=0)
haz = np.zeros((HEIGHT, WIDTH, 4), np.uint8)
haz[permanent & land] = (37, 99, 235, 200)
classes = [(1, 2, (253, 224, 71, 200)), (3, 5, (251, 146, 60, 230)), (6, len(YEARS), (239, 68, 68, 245))]
for lo, hi, col in classes:
    haz[(count >= lo) & (count <= hi)] = col
mercator_png(haz, IMG / 'hazard.png')

big = max(YEARS, key=lambda y: exposure(flood[y])['area'])
by_year = {r['year']: r for r in annual}
keys = ('area', 'people', 'crop', 'built')
typical = {k: float(np.median([r[k] for r in annual])) for k in keys}
scenarios = [{'name': 'Typical monsoon', 'rule': 'Median of the mapped years (mostly river water and irrigated fields)', **{k: round(typical[k]) for k in keys}},
             {'name': 'Like 2010', 'rule': 'River flood on the Indus', **{k: by_year[2010][k] for k in keys}},
             {'name': f'Like {big}', 'rule': 'Largest mapped season', **{k: by_year[big][k] for k in keys}}]

# likelihood: how often was a large season seen?
areas = np.array([r['area'] for r in annual], float)
def wilson(k, n, z=1.96):
    p = k / n; d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(100 * (c - h)), round(100 * (c + h))]
chance = []
by = {r['year']: r['area'] for r in annual}
for label, t in (('at least twice the typical season', 2 * float(np.median(areas))), ('as large as 2010 or larger', by[2010])):
    k = int((areas >= t).sum())
    chance.append({'label': label, 'threshold': round(t), 'count': k, 'of': len(areas), 'percent': round(100 * k / len(areas)), 'range': wilson(k, len(areas))})

def gumbel(peaks, periods=(2, 5, 10, 25, 50)):
    x = np.array(list(peaks.values()), float)
    beta = x.std(ddof=1) * math.sqrt(6) / math.pi; mu = x.mean() - .5772 * beta
    return {str(T): round(float(mu - beta * math.log(-math.log(1 - 1 / T)))) for T in periods}
flow = {n: {**v, 'peaks': {y: round(p) for y, p in v['peaks'].items()}, 'levels': gumbel(v['peaks'])}
        for n, v in json.loads((HERE / 'flow.json').read_text()).items()}

out = {'bbox': [W, S, E, N], 'generated': time.strftime('%Y-%m-%d'), 'annual': annual, 'spread': spread,
       'radar2025': radar, 'scenarios': scenarios, 'chance': chance, 'typical': round(float(np.median(areas))), 'typicalExposure': {k: round(typical[k]) for k in keys},
       'largest': big, 'flow': flow}
(DATA / 'flood.json').write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
for r in annual:
    print(r['year'], r['area'], 'km2', int(r['people']), 'people', r['crop'], 'crop', r['clear'], '% clear', r['composites'])
print('spread', [(s['date'], s['area']) for s in spread])
print('radar', radar); print('scenarios', scenarios); print('chance', chance)
