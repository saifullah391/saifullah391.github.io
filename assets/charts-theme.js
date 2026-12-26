/* Keep Chart.js colours in step with the light/dark theme. */
(function () {
  function theme() {
    const light = document.documentElement.dataset.theme === 'light';
    Chart.defaults.color = light ? '#334155' : '#cbd5e1';
    Chart.defaults.borderColor = light ? 'rgba(15,23,42,.12)' : 'rgba(186,230,253,.12)';
    Object.values(Chart.instances).forEach((c) => c.update());
  }
  theme();
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
