// Flood case study: animation, charts, likelihood and the live river forecast.
(function () {
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const people = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : fmt(Math.round(n / 1000) * 1000);
  const IMG = '../assets/img/flood/';
  const rows = (id, list) => { $(id).innerHTML = list.map((r) => '<tr>' + r.map((c) => `<td>${c}</td>`).join('') + '</tr>').join(''); };

  // a satellite basemap zoomed closely to the study area
  const makeMap = (el, bounds) => {
    const m = L.map(el, { scrollWheelZoom: false, zoomSnap: .25 });
    L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg', { maxZoom: 12, attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless 2020</a> by EOX (modified Copernicus Sentinel data), CC BY-NC-SA 4.0' }).addTo(m);
    L.control.scale({ imperial: false }).addTo(m);
    m.fitBounds(bounds, { padding: [4, 4] });
    return m;
  };

  fetch('../data/flood/flood.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(run).catch(() => {
    $('flood-status').textContent = 'The flood data could not be loaded. Reload the page to try again.';
  });

  function run(d) {
    const [w, s, e, n] = d.bbox;
    const bounds = [[s, w], [n, e]];
    $('flood-status').textContent = `Satellite record processed ${d.generated}.`;

    // --- animation -------------------------------------------------------
    const map = makeMap($('flood-map'), bounds);
    L.rectangle(bounds, { color: '#94a3b8', weight: 1, dashArray: '4 6', fill: false, interactive: false }).addTo(map);
    const modes = {
      spread: d.spread.map((f, i) => ({ label: f.date + ' 2022', img: `spread-${String(i).padStart(2, '0')}.png`, v: f })),
      years: d.annual.map((f) => ({ label: String(f.year), img: `year-${f.year}.png`, v: f })),
    };
    let mode = 'spread', frame = 0, timer = null, layer = null;
    Object.values(modes).flat().forEach((f) => { new Image().src = IMG + f.img; });
    const show = (i) => {
      const list = modes[mode];
      frame = (i + list.length) % list.length;
      const f = list[frame];
      const next = L.imageOverlay(IMG + f.img, bounds, { opacity: .92, alt: `Water mapped, ${f.label}` }).addTo(map);
      const old = layer; layer = next;
      if (old) setTimeout(() => map.removeLayer(old), 120);
      $('flood-date').textContent = f.label;
      $('flood-range').max = list.length - 1;
      $('flood-range').value = frame;
      $('flood-range').setAttribute('aria-valuetext', f.label);
      const t = d.typicalExposure;
      const above = (k, unit) => mode === 'years' ? `<small>${f.v[k] >= t[k] ? '+' : '−'}${unit(Math.abs(f.v[k] - t[k]))} vs typical year</small>` : '<small>reached so far</small>';
      $('flood-count').innerHTML = [
        ['area', 'km² under new water', fmt], ['people', 'people living there', people],
        ['crop', 'km² of cropland', fmt], ['built', 'km² of built-up land', fmt],
      ].map(([k, label, u]) => `<div><b>${u(f.v[k])}</b><span>${label}</span>${above(k, u)}</div>`).join('');
    };
    const stop = () => { clearInterval(timer); timer = null; $('flood-play').textContent = 'Play'; };
    const play = () => {
      stop(); $('flood-play').textContent = 'Pause';
      timer = setInterval(() => show(frame + 1), mode === 'spread' ? 900 : 1100);
    };
    const setMode = (m) => {
      mode = m;
      document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
      show(0);
    };
    $('flood-play').addEventListener('click', () => (timer ? stop() : play()));
    $('flood-range').addEventListener('input', (ev) => { stop(); show(+ev.target.value); });
    document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
    setMode('spread');
    // start when the map is on screen, unless the visitor prefers less motion
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const io = new IntersectionObserver(([x]) => { if (x.isIntersecting) { io.disconnect(); play(); } }, { threshold: .4 });
      io.observe($('flood-map'));
    }

    // --- static maps -----------------------------------------------------
    const still = (id, img, alt) => { const m = makeMap($(id), bounds); L.imageOverlay(IMG + img, bounds, { opacity: .92, alt }).addTo(m); };
    still('hazard-map', 'hazard.png', 'How often each place was under new water');
    if (d.radar2025) {
      still('radar-map', 'radar-2025.png', 'New water mapped by radar in 2025');
      $('radar-note').textContent = `Radar found ${fmt(d.radar2025.area)} km² of new water inside the study area, with about ${people(d.radar2025.people)} people living there.`;
    }

    // --- impact and likelihood --------------------------------------------
    rows('scenario-body', d.scenarios.map((x) => [`<strong>${x.name}</strong><br><small>${x.rule}</small>`, fmt(x.area), people(x.people), fmt(x.crop), fmt(x.built)]));
    $('chance').innerHTML = d.chance.map((c) => `<li>A season ${c.label} (over ${fmt(c.threshold)} km²) happened in <strong>${c.count} of ${c.of}</strong> mapped years: roughly a ${c.percent}% chance in any one year (95% range ${c.range[0]}–${c.range[1]}%).</li>`).join('');
    const names = Object.keys(d.flow);
    rows('levels-body', names.map((k) => [k, ...['2', '5', '10', '25', '50'].map((T) => fmt(d.flow[k].levels[T]))]));

    // --- charts -------------------------------------------------------------
    const charts = () => {
      if (!window.Chart) return;
      const css = getComputedStyle(document.documentElement);
      const ink = css.getPropertyValue('--muted').trim(), grid = css.getPropertyValue('--border').trim();
      const axes = (title) => ({ x: { ticks: { color: ink }, grid: { color: grid } }, y: { beginAtZero: true, ticks: { color: ink }, grid: { color: grid }, title: { display: true, text: title, color: ink } } });
      ['area-chart', 'flow-chart'].forEach((id) => { const c = Chart.getChart($(id)); if (c) c.destroy(); });
      new Chart($('area-chart'), { type: 'bar', data: { labels: d.annual.map((a) => a.year), datasets: [{ label: 'New monsoon water, km²', data: d.annual.map((a) => a.area), backgroundColor: d.annual.map((a) => a.area >= d.chance[0].threshold ? '#ef4444' : '#14b8a6') }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: axes('km²') } });
      const years = Object.keys(d.flow.Guddu.peaks);
      new Chart($('flow-chart'), { type: 'line', data: { labels: years, datasets: [['Guddu', '#38bdf8'], ['Kotri', '#d4af37']].map(([k, c]) => ({ label: `${k} yearly peak`, data: years.map((y) => d.flow[k].peaks[y]), borderColor: c, backgroundColor: c, pointRadius: 2 })) }, options: { maintainAspectRatio: false, plugins: { legend: { labels: { color: ink } } }, scales: axes('m³/s (modelled)') } });
    };
    charts();
    new MutationObserver(charts).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // --- live 30-day river forecast -----------------------------------------
    const q = new URLSearchParams({ latitude: names.map((k) => d.flow[k].lat).join(','), longitude: names.map((k) => d.flow[k].lon).join(','), daily: 'river_discharge', forecast_days: '30' });
    fetch('https://flood-api.open-meteo.com/v1/flood?' + q).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((res) => {
      rows('forecast-body', [].concat(res).map((x, i) => {
        const k = names[i];
        const vals = x.daily.river_discharge.map((v, j) => [v, x.daily.time[j]]).filter((p) => p[0] != null);
        if (!vals.length) return [k, 'No data', '–', '–'];
        const [peak, day] = vals.reduce((a, b) => (b[0] > a[0] ? b : a));
        const L2 = d.flow[k].levels;
        const level = ['50', '25', '10', '5', '2'].find((T) => peak >= L2[T]);
        return [k, fmt(peak), day, level ? `above the ${level}-year level` : 'below the 2-year level'];
      }));
      $('forecast-status').textContent = `Forecast fetched ${new Date().toLocaleString()}.`;
    }).catch(() => {
      rows('forecast-body', [['Forecast unavailable right now.', '', '', '']]);
      $('forecast-status').textContent = 'The river forecast service could not be reached.';
    });
  }
})();
