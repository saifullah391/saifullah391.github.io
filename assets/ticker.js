/* Homepage: monitoring ticker and the air-quality / earthquake summaries. */
(function () {
  'use strict';
  const bar = document.getElementById('ticker');
  if (!bar || !window.Geo) return;
  const { category, fmtTime, esc } = window.Geo;
  const $ = (id) => document.getElementById(id);
  const track = $('ticker-track'), pause = $('ticker-pause');
  const AIR = 'projects/pakistan-air-quality.html', EQ = 'projects/pakistan-earthquakes.html';

  pause.addEventListener('click', () => {
    const paused = bar.classList.toggle('paused');
    pause.setAttribute('aria-pressed', String(paused));
    pause.textContent = paused ? 'Resume' : 'Pause';
  });

  const item = (href, dot, html, fresh) => `<li><a href="${href}"><i class="t-dot${fresh ? ' fresh' : ''}" style="--c:${dot}"></i><span>${html}</span></a></li>`;
  const state = { air: null, eq: null };

  function render() {
    const items = [], { air, eq } = state;
    if (air && air.cities) {
      ['Lahore', 'Islamabad'].forEach((n) => {
        const c = air.cities.find((x) => x.name === n), k = category(c.aqi);
        items.push(item(AIR, k.color, c.aqi === null ? `${n} AQI unavailable` : `${n} AQI <b class="${k.unhealthy ? 'bad' : ''}">${c.aqi}</b> ${k.label}${air.stale ? ' (stale)' : ''}`, !air.stale));
      });
    } else items.push(item(AIR, '#64748b', air ? 'Air quality unavailable' : 'Loading air quality…'));
    if (eq && eq.events) {
      const e = eq.events[0];
      items.push(e ? item(EQ, e.mag >= 5.5 ? '#d4af37' : '#7dd3fc', `Recent earthquake <b class="${e.mag >= 5.5 ? 'sig' : ''}">M ${e.mag.toFixed(1)}</b> ${esc(e.place)}, ${fmtTime(e.time)}${eq.stale ? ' (stale)' : ''}`, !eq.stale && Date.now() - e.time < 864e5)
        : item(EQ, '#64748b', 'No M4+ earthquake in the region in 30 days'));
    } else items.push(item(EQ, '#64748b', eq ? 'Earthquake feed unavailable' : 'Loading earthquakes…'));
    const times = [];
    if (air && air.measured) times.push(`air model ${fmtTime(air.measured)}`);
    if (eq && eq.fetched) times.push(`quakes checked ${fmtTime(eq.fetched)}`);
    if (times.length) items.push(`<li class="t-time">Updated: ${times.join(' · ')}</li>`);
    const list = items.join('');
    // second copy makes the scroll seamless; hidden from keyboard and screen readers
    track.innerHTML = `<ul>${list}</ul><ul aria-hidden="true">${list.replace(/<a /g, '<a tabindex="-1" ')}</ul>`;
  }

  function summaries() {
    const { air, eq } = state, box = $('air-summary'), qbox = $('quake-summary');
    if (box && air) {
      if (!air.cities) box.innerHTML = '<p class="m-state">Live air quality is unavailable right now. <a href="' + AIR + '">The dashboard</a> still has the historical charts.</p>';
      else {
        const top = air.cities.filter((c) => c.aqi !== null).sort((a, b) => b.aqi - a.aqi).slice(0, 5);
        box.innerHTML = (top.length ? '<ol class="m-list">' + top.map((c) => `<li><i style="background:${category(c.aqi).color}"></i><span>${c.name}</span><small>${category(c.aqi).label}</small><b>${c.aqi}</b></li>`).join('') + '</ol>' : '<p class="m-state">No readings available.</p>')
          + `<p class="m-note">${air.stale ? '<strong>Stale data.</strong> ' : ''}US AQI, modelled estimate (CAMS via Open-Meteo), ${air.measured ? fmtTime(air.measured) : 'time unknown'}.</p>`;
      }
    }
    if (qbox && eq) {
      if (!eq.events) qbox.innerHTML = '<p class="m-state">The USGS feed is unavailable right now.</p>';
      else qbox.innerHTML = (eq.events.length ? '<ol class="m-list">' + eq.events.slice(0, 5).map((e) => `<li><i style="background:${e.mag >= 5.5 ? '#d4af37' : '#7dd3fc'}"></i><span><a href="${esc(e.url)}">${esc(e.place)}</a></span><small>${fmtTime(e.time)}</small><b>M ${e.mag.toFixed(1)}</b></li>`).join('') + '</ol>' : '<p class="m-state">No M4+ events in the last 30 days.</p>')
        + `<p class="m-note">${eq.stale ? '<strong>Stale data.</strong> ' : ''}Source: USGS. Checked ${fmtTime(eq.fetched)}. Not a warning service.</p>`;
    }
  }

  function load() {
    const done = () => { render(); summaries(); };
    window.Geo.air().then((r) => { state.air = r; }, () => { state.air = {}; }).then(done);
    window.Geo.quakes({ region: 'pk', minmag: 4 }).then((r) => { state.eq = r; }, () => { state.eq = {}; }).then(done);
  }
  render(); load();
  setInterval(() => { if (!document.hidden) load(); }, 15 * 60e3);
})();
