"""Download open data and write the JSON files behind the three interactive dashboards.

Usage:  python fetch_data.py            (needs only the 'requests' package)

Sources (no account or key needed):
  air    CAMS global air-quality analysis/forecast, via the Open-Meteo Air Quality API
  solar  NASA POWER solar radiation climatology
  quakes USGS earthquake catalogue (FDSN event service)
"""
import datetime as dt
import json
import pathlib
import time

import requests

OUT = pathlib.Path(__file__).resolve().parents[2] / 'data' / 'dash'
LAST_YEAR = dt.date.today().year - 1          # last complete calendar year
CITIES = [  # name, latitude, longitude
    ('Karachi', 24.86, 67.01), ('Lahore', 31.55, 74.34), ('Faisalabad', 31.42, 73.08),
    ('Islamabad', 33.69, 73.06), ('Multan', 30.20, 71.47),
    ('Gujranwala', 32.16, 74.19), ('Sialkot', 32.49, 74.53), ('Bahawalpur', 29.40, 71.68),
    ('Sargodha', 32.08, 72.67), ('Peshawar', 34.01, 71.58), ('D.I. Khan', 31.83, 70.90),
    ('Hyderabad', 25.40, 68.37), ('Sukkur', 27.70, 68.86), ('Jacobabad', 28.28, 68.44),
    ('Quetta', 30.18, 66.98), ('Gwadar', 25.12, 62.32), ('Gilgit', 35.92, 74.31),
    ('Skardu', 35.30, 75.62), ('Muzaffarabad', 34.37, 73.47),
]


def get(url, **params):
    for attempt in range(5):
        r = requests.get(url, params=params, timeout=180)
        if r.status_code == 200:
            return r.json()
        print('  retry', r.status_code, r.text[:200])
        time.sleep(20 * (attempt + 1))
    r.raise_for_status()


def mean(values, ndigits=1):
    return round(sum(values) / len(values), ndigits) if values else None


def save(name, obj):
    OUT.mkdir(parents=True, exist_ok=True)
    obj['generated'] = dt.date.today().isoformat()
    (OUT / f'{name}.json').write_text(json.dumps(obj, separators=(',', ':')), encoding='utf-8')
    print('wrote', name)


def air():
    end = dt.date.today().replace(day=1) - dt.timedelta(days=1)   # last complete month
    cities = []
    for name, lat, lon in CITIES:
        h = get('https://air-quality-api.open-meteo.com/v1/air-quality', latitude=lat, longitude=lon,
                hourly='pm2_5', start_date='2023-01-01', end_date=end.isoformat(),
                timezone='Asia/Karachi', domains='cams_global')['hourly']
        days = {}
        for t, v in zip(h['time'], h['pm2_5']):
            if v is not None:
                days.setdefault(t[:10], []).append(v)
        daily = {d: sum(v) / len(v) for d, v in days.items() if len(v) >= 18}
        months = {}
        for d, v in daily.items():
            months.setdefault(d[:7], []).append(v)
        year = [v for d, v in daily.items() if d[:4] == str(LAST_YEAR)]
        if len(year) < 350:
            raise SystemExit(f'{name}: only {len(year)} valid days in {LAST_YEAR}; run again later')
        cities.append({'name': name, 'lat': lat, 'lon': lon, 'annual': mean(year),
                       'over': sum(v > 15 for v in year), 'days': len(year),
                       'months': {m: mean(v) for m, v in sorted(months.items())}})
        print(' air', name, cities[-1]['annual'])
        time.sleep(2)
    save('air', {'year': LAST_YEAR, 'cities': cities})


def solar():
    months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
    cities = []
    for name, lat, lon in CITIES:
        d = get('https://power.larc.nasa.gov/api/temporal/climatology/point', parameters='ALLSKY_SFC_SW_DWN',
                community='RE', latitude=lat, longitude=lon, format='JSON')
        p = d['properties']['parameter']['ALLSKY_SFC_SW_DWN']
        cities.append({'name': name, 'lat': lat, 'lon': lon, 'annual': round(p['ANN'], 2),
                       'months': [round(p[m], 2) for m in months]})
        print(' solar', name, cities[-1]['annual'])
    save('solar', {'cities': cities, 'period': d['header'].get('range', d['header'].get('start', ''))})


def quakes():
    d = get('https://earthquake.usgs.gov/fdsnws/event/1/query', format='geojson', starttime='2000-01-01',
            endtime=f'{LAST_YEAR + 1}-01-01', minmagnitude=4.5, minlatitude=23, maxlatitude=38,
            minlongitude=60, maxlongitude=78, eventtype='earthquake', orderby='time-asc')
    events = []
    for f in d['features']:
        p, (lon, lat, depth) = f['properties'], f['geometry']['coordinates']
        when = dt.datetime.fromtimestamp(p['time'] / 1000, dt.timezone.utc).date().isoformat()
        events.append([when, round(lat, 3), round(lon, 3), round(depth or 0, 1), p['mag'], p['place'] or ''])
    print(' quakes', len(events))
    save('quakes', {'year': LAST_YEAR, 'events': events})


if __name__ == '__main__':
    for job in (quakes, solar, air):
        job()
