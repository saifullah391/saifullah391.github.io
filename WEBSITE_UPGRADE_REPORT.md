# Website upgrade report

Branch: `portfolio-upgrade`, reviewed and published to `main`.

## Changes

**Design and branding**
- Deep navy, emerald teal, ice blue and gold palette in both themes.
- Name shown as Saif Ullah Bhutta, with the line "GIS | Remote Sensing | GeoAI | Earth Observation".
- New social preview image (`assets/og-image.png`).
- The compact menu now starts at 1140 px so the longer name and the links do not collide.

**Homepage order**
Ticker, hero, figures, profile and CV, projects, comparison, live air and earthquake summaries, experience, education, skills, expertise, map, contact.

**Projects**
- Six thumbnails made from your own imagery and the dashboard datasets.
- "View Project" and "GitHub Code" buttons, a "Monitoring" filter, and code buttons on the three case studies.
- The admin form has new optional fields: code link, headline result and its label, Monitoring flag.

**Live features**
- Ticker with pause/resume. It becomes a static list when reduced motion is on.
- Air quality monitor: 20 cities (including your 10), highest city highlighted, map, searchable ranking, 7 days plus 3-day forecast, monthly history, stale and unavailable messages.
- Earthquake monitor: region or global, magnitude and date filters, latest and largest event, scaled markers, table with USGS report links, long-term charts.
- Maps have Standard and Satellite layers, a scale bar and attribution. The homepage map gained a scale bar.

**Code layout**
`assets/geo.js` (data), `ticker.js`, `air.js`, `quakes.js`, `solar.js`, `charts-theme.js`. `dash.js` was removed.

## Data providers

No API key, account or backend is needed. GitHub Pages hosting is unchanged.

| Data | Provider | Refresh | Terms to check |
| --- | --- | --- | --- |
| Air quality | [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api), CAMS model | Cached 15 min; reloads every 15 min on the homepage, 30 min on the monitor | [Free tier is for non-commercial use](https://open-meteo.com/en/terms), with attribution |
| Earthquakes | [USGS catalogue API](https://earthquake.usgs.gov/fdsnws/event/1/) | Cached 5 min; reloads every 10 min on the monitor | Credit USGS |
| Satellite layer | [EOX Sentinel-2 cloudless 2020](https://s2maps.eu) | Static | CC BY-NC-SA 4.0 (non-commercial) |
| Standard layer | OpenStreetMap tiles | Static | [Tile usage policy](https://operations.osmfoundation.org/policies/tiles/); not for heavy traffic |

If the site is ever used commercially, get a paid Open-Meteo plan and a differently licensed satellite layer. A paid API key must not go into these public files; it would need a small server or serverless proxy.

To refresh the saved historical data: `python code/dashboards/fetch_data.py` (needs `requests`).

## Tests run

| Test | Result |
| --- | --- |
| Data layer: AQI boundaries, fresh, stale, failed with and without a saved copy, bad response, empty feed (3 Node tests, run from a temporary folder, not kept in the repository) | Passed |
| Local links, `projects.json`, `admin/config.yml`, JavaScript syntax | Passed |
| Horizontal overflow and broken images at 320, 375, 768, 1024, 1440 px | Passed after fixing overflow on the earthquake table |
| Ticker pause, project filter and search, mobile menu and Escape, city search, earthquake filters, empty and invalid date range | Passed |
| Both providers unreachable (homepage and both monitors) | Clear messages shown; saved history still loads |
| Keyboard | Spot check of tabbing and focus outline on the homepage only |

The site has no build or lint step.

## Limitations

- Air values are **modelled estimates** on cells of about 40 km, not ground monitors. Islamabad and Rawalpindi can share a cell.
- The earthquake page is event monitoring, not prediction or warning.
- The CV PDF still says "Saif Ullah". Please export it again with your full name.
- No LiDAR, road-network or cadastral thumbnails: there is no project of yours behind them.
- The before/after sliders, project search and case-study text are unchanged apart from styling.
- Tested only in Chromium-based browsers. Not tested in Firefox, Safari, on a real phone or with a screen reader.
- The admin page was not tried after adding its new fields.

## Screenshots

In the `screenshots` folder next to the repository (not part of the website).
