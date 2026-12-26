/* Rooftop solar dashboard. Data: data/dash/solar.json */
(function () {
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
  const makeMap = () => window.Geo.baseMap('map', [30.2, 69.8], 5);
  const dot = (map, lat, lon, color, radius) => L.circleMarker([lat, lon], { radius, color: '#0f172a', weight: 1, fillColor: color, fillOpacity: .9 }).addTo(map);
  const scale = (stops) => (v) => (stops.find((s) => v <= s[0]) || stops[stops.length - 1])[1];
  const stats = (items) => { $('stats').innerHTML = items.map(([v, k]) => `<div><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join(''); };
  const options = (sel, names, value) => { sel.innerHTML = names.map((n) => `<option>${esc(n)}</option>`).join(''); sel.value = value; };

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

  theme();
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  fetch('../data/dash/solar.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(solar)
    .catch((e) => { console.error(e); $('stats').innerHTML = '<div><b>Could not load</b><span>Please reload the page.</span></div>'; });
})();
