/* Interactive dashboards: air quality, solar resource, earthquakes. Data: data/dash/*.json */
(function () {
  const kind = document.body.dataset.dash;
  if (!kind) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const charts = [];

  function theme() {
    const light = document.documentElement.dataset.theme === 'light';
    Chart.defaults.color = light ? '#334155' : '#cbd5e1';
    Chart.defaults.borderColor = light ? 'rgba(15,23,42,.12)' : 'rgba(226,232,240,.12)';
    charts.forEach((c) => c.update());
  }
  function chart(id, config) {
    config.options = Object.assign({ responsive: true, maintainAspectRatio: false }, config.options);
    const c = new Chart($(id), config);
    charts.push(c);
    return c;
  }
  function makeMap() {
    const map = L.map('map', { scrollWheelZoom: false }).setView([30.2, 69.8], 5);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, className: 'osm-tiles', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    return map;
  }
  const dot = (map, lat, lon, color, radius) => L.circleMarker([lat, lon], { radius, color: '#0f172a', weight: 1, fillColor: color, fillOpacity: .9 }).addTo(map);
  const scale = (stops) => (v) => (stops.find((s) => v <= s[0]) || stops[stops.length - 1])[1];
  const stats = (items) => { $('stats').innerHTML = items.map(([v, k]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join(''); };
  const options = (sel, names, value) => { sel.innerHTML = names.map((n) => `<option>${esc(n)}</option>`).join(''); sel.value = value; };

  function air(d) {
    const cities = [...d.cities].sort((a, b) => b.annual - a.annual);
    const color = scale([[15, '#22c55e'], [25, '#eab308'], [35, '#f97316'], [55, '#ef4444'], [999, '#a855f7']]);
    const months = Object.keys(cities[0].months);
    const map = makeMap(), city = $('city'), other = $('other');
    const names = d.cities.map((c) => c.name);
    options(city, names, 'Lahore'); options(other, names, 'Karachi');
    cities.forEach((c) => dot(map, c.lat, c.lon, color(c.annual), 6 + c.annual / 8)
      .bindPopup(`<strong>${esc(c.name)}</strong><br>${d.year} mean PM2.5: ${c.annual} µg/m³`)
      .on('click', () => { city.value = c.name; draw(); }));
    chart('rank', { type: 'bar', data: { labels: cities.map((c) => c.name), datasets: [{ label: `Mean PM2.5 in ${d.year} (µg/m³)`, data: cities.map((c) => c.annual), backgroundColor: cities.map((c) => color(c.annual)) }] }, options: { indexAxis: 'y', scales: { y: { ticks: { autoSkip: false } } } } });
    const line = chart('series', { type: 'line', data: { labels: months, datasets: [{ borderColor: '#f97316', backgroundColor: '#f97316', tension: .3 }, { borderColor: '#38bdf8', backgroundColor: '#38bdf8', tension: .3 }] }, options: { interaction: { mode: 'index', intersect: false }, scales: { y: { beginAtZero: true, title: { display: true, text: 'µg/m³' } } } } });
    function draw() {
      const c = d.cities.find((x) => x.name === city.value), o = d.cities.find((x) => x.name === other.value);
      [c, o].forEach((x, i) => { line.data.datasets[i].label = x.name; line.data.datasets[i].data = months.map((m) => x.months[m] ?? null); });
      line.update();
      const peak = months.reduce((a, b) => (c.months[b] > c.months[a] ? b : a));
      stats([[`${c.annual} µg/m³`, `${c.name}: mean PM2.5, ${d.year}`], [`${(c.annual / 5).toFixed(1)}×`, 'the WHO annual guideline (5 µg/m³)'], [`${c.over} / ${c.days}`, `days above the WHO 24-hour guideline (15)`], [`${c.months[peak]} µg/m³`, `worst month: ${MONTHS[+peak.slice(5) - 1]} ${peak.slice(0, 4)}`]]);
    }
    const refreshLive = live(d.cities, city);
    city.onchange = () => { draw(); refreshLive(); };
    other.onchange = draw; draw();
  }

  /* Live readings and short forecast, fetched by the visitor's browser from Open-Meteo (CAMS). */
  function live(cities, select) {
    const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?' + new URLSearchParams({
      latitude: cities.map((c) => c.lat).join(','), longitude: cities.map((c) => c.lon).join(','),
      current: 'pm2_5,us_aqi', hourly: 'pm2_5', past_days: 7, forecast_days: 3,
      domains: 'cams_global', timezone: 'Asia/Karachi' });
    let data = null, line = null, bars = null;
    const color = scale([[50, '#22c55e'], [100, '#eab308'], [150, '#f97316'], [200, '#ef4444'], [300, '#a855f7'], [9999, '#7f1d1d']]);
    const when = (t) => `${+t.slice(8, 10)} ${MONTHS[+t.slice(5, 7) - 1]} ${t.slice(11, 16)}`;
    function draw() {
      if (!data) return;
      const i = cities.findIndex((c) => c.name === select.value), now = data[i].current, h = data[i].hourly;
      $('live-status').textContent = `${cities[i].name}: PM2.5 ${now.pm2_5} µg/m³, US AQI ${now.us_aqi}, at ${when(now.time)} Pakistan time.`;
      const past = h.pm2_5.map((v, k) => (h.time[k] <= now.time ? v : null));
      const next = h.pm2_5.map((v, k) => (h.time[k] >= now.time ? v : null));
      const labels = h.time.map(when);
      const sets = [
        { label: 'Last 7 days', data: past, borderColor: '#f97316', backgroundColor: '#f97316', pointRadius: 0 },
        { label: 'Forecast', data: next, borderColor: '#94a3b8', backgroundColor: '#94a3b8', borderDash: [6, 4], pointRadius: 0 }];
      if (!line) line = chart('live-line', { type: 'line', data: { labels, datasets: sets }, options: { interaction: { mode: 'index', intersect: false }, scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { beginAtZero: true, title: { display: true, text: 'PM2.5 µg/m³' } } } } });
      else { line.data.labels = labels; line.data.datasets = sets; line.update(); }
      const ranked = cities.map((c, k) => [c.name, data[k].current.us_aqi]).sort((a, b) => b[1] - a[1]);
      const bd = { labels: ranked.map((r) => r[0]), datasets: [{ label: 'US AQI now', data: ranked.map((r) => r[1]), backgroundColor: ranked.map((r) => color(r[1])) }] };
      if (!bars) bars = chart('live-bars', { type: 'bar', data: bd, options: { scales: { x: { ticks: { autoSkip: false, maxRotation: 90, minRotation: 60 } }, y: { beginAtZero: true } } } });
      else { bars.data = bd; bars.update(); }
    }
    function load() {
      fetch(url, { cache: 'no-cache' })
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((j) => { data = j; draw(); })
        .catch((e) => { console.error(e); $('live-status').textContent = 'Live readings are unavailable right now. The historical charts below still work.'; });
    }
    load();
    setInterval(load, 60 * 60 * 1000);
    return draw;
  }

  function solar(d) {
    const cities = [...d.cities].sort((a, b) => b.annual - a.annual);
    const color = scale([[4.5, '#64748b'], [5, '#fde68a'], [5.4, '#fbbf24'], [5.7, '#f97316'], [99, '#dc2626']]);
    const map = makeMap(), city = $('city'), size = $('size'), pr = $('pr');
    options(city, d.cities.map((c) => c.name), 'Lahore');
    cities.forEach((c) => dot(map, c.lat, c.lon, color(c.annual), 9)
      .bindPopup(`<strong>${esc(c.name)}</strong><br>${c.annual} kWh/m² per day`)
      .on('click', () => { city.value = c.name; draw(); }));
    chart('rank', { type: 'bar', data: { labels: cities.map((c) => c.name), datasets: [{ label: 'Annual mean sunlight (kWh/m² per day)', data: cities.map((c) => c.annual), backgroundColor: cities.map((c) => color(c.annual)) }] }, options: { indexAxis: 'y', scales: { y: { ticks: { autoSkip: false } } } } });
    const bars = chart('series', { type: 'bar', data: { labels: MONTHS, datasets: [{ label: 'Estimated output (kWh per month)', backgroundColor: '#fbbf24' }] }, options: { scales: { y: { beginAtZero: true } } } });
    const days = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    function draw() {
      const c = d.cities.find((x) => x.name === city.value);
      const kw = Math.max(0, +size.value || 0), ratio = +pr.value / 100;
      $('prv').textContent = pr.value + '%';
      const out = c.months.map((v, i) => Math.round(v * days[i] * kw * ratio));
      bars.data.datasets[0].data = out; bars.update();
      const total = out.reduce((s, v) => s + v, 0);
      const best = out.indexOf(Math.max(...out)), worst = out.indexOf(Math.min(...out));
      stats([[`${c.annual}`, `kWh/m² per day in ${c.name}`], [`${total.toLocaleString('en')} kWh`, `estimated yearly output of ${kw} kW`], [`${out[best].toLocaleString('en')} kWh`, `best month: ${MONTHS[best]}`], [`${out[worst].toLocaleString('en')} kWh`, `weakest month: ${MONTHS[worst]}`]]);
    }
    city.onchange = size.oninput = pr.oninput = draw; draw();
  }

  function quakes(d) {
    const color = scale([[69.9, '#ef4444'], [299.9, '#f59e0b'], [9999, '#3b82f6']]);
    const map = makeMap(), mag = $('mag'), from = $('from');
    const layer = L.layerGroup().addTo(map);
    const renderer = L.canvas({ padding: .5 });
    const years = []; for (let y = 2000; y <= d.year; y++) years.push(y);
    options(from, years, '2000');
    const perYear = chart('series', { type: 'bar', data: { labels: [], datasets: [{ label: 'Earthquakes per year', backgroundColor: '#38bdf8' }] } });
    const mags = chart('mags', { type: 'bar', data: { labels: ['4.5–4.9', '5.0–5.4', '5.5–5.9', '6.0–6.4', '6.5–6.9', '7.0+'], datasets: [{ label: 'Events by magnitude (log scale)', backgroundColor: '#a855f7' }] }, options: { scales: { y: { type: 'logarithmic', min: .8 } } } });
    const depths = chart('depths', { type: 'doughnut', data: { labels: ['Shallow (< 70 km)', 'Intermediate (70–300 km)', 'Deep (> 300 km)'], datasets: [{ data: [], backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6'] }] } });
    function draw() {
      const min = +mag.value, start = +from.value;
      $('magv').textContent = min.toFixed(1);
      const ev = d.events.filter((e) => e[4] >= min && +e[0].slice(0, 4) >= start);
      layer.clearLayers();
      ev.forEach(([date, lat, lon, depth, m, place]) => L.circleMarker([lat, lon], { renderer, radius: Math.pow(1.9, m - 4.5) * 3, color: color(depth), weight: 1, fillColor: color(depth), fillOpacity: .35 })
        .bindPopup(`<strong>M ${m}</strong> · ${date}<br>${esc(place)}<br>depth ${depth} km`).addTo(layer));
      const ys = years.filter((y) => y >= start);
      perYear.data.labels = ys; perYear.data.datasets[0].data = ys.map((y) => ev.filter((e) => +e[0].slice(0, 4) === y).length); perYear.update();
      const bins = [0, 0, 0, 0, 0, 0]; ev.forEach((e) => bins[Math.min(5, Math.floor((e[4] - 4.5) * 2 + 1e-6))]++);
      mags.data.datasets[0].data = bins; mags.update();
      const dp = [0, 0, 0]; ev.forEach((e) => dp[e[3] < 70 ? 0 : e[3] < 300 ? 1 : 2]++);
      depths.data.datasets[0].data = dp; depths.update();
      const big = ev.reduce((a, b) => (!a || b[4] > a[4] ? b : a), null);
      stats([[ev.length.toLocaleString('en'), `earthquakes of M ${min.toFixed(1)}+ since ${start}`], [String(ev.filter((e) => e[4] >= 6).length), 'of magnitude 6.0 or more'], [big ? `M ${big[4]}` : '–', big ? `largest: ${big[0]}` : 'no events match'], [ev.length ? `${Math.round(100 * dp[0] / ev.length)}%` : '–', 'shallower than 70 km']]);
    }
    mag.oninput = from.onchange = draw; draw();
  }

  theme();
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  fetch(`../data/dash/${kind}.json`, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then({ air, solar, quakes }[kind])
    .catch((e) => { console.error(e); $('stats').innerHTML = '<div><b>Could not load</b><span>Please reload the page.</span></div>'; });
})();
