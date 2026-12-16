/** @author Gabriel Chiazor Unomah (THEABZBRAND) */
import { mountVes } from './ves/view.mjs';
import { mountSeismic } from './seismic/view.mjs';

const modules = { ves: mountVes, seismic: mountSeismic };
const names = Object.keys(modules);
const mounted = new Set();
const tabs = names.map(name => document.querySelector('#tab-' + name));

function showLab() {
  const hash = location.hash.slice(1);
  const active = names.includes(hash) ? hash : 'ves';
  document.documentElement.dataset.lab = active;
  names.forEach((name, i) => {
    const selected = name === active;
    // Keep the hash as a route so fragment navigation never scrolls past the tabs.
    const panel = document.getElementById(tabs[i].getAttribute('aria-controls'));
    tabs[i].setAttribute('aria-selected', String(selected));
    tabs[i].tabIndex = selected ? 0 : -1;
    panel.hidden = !selected;
    if (selected && !mounted.has(name)) {
      modules[name](panel);
      mounted.add(name);
    }
  });
}

document.querySelector('.tabs').addEventListener('keydown', event => {
  const index = tabs.indexOf(event.target);
  if (index === -1 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : 1 - index;
  location.hash = names[next];
  tabs[next].focus();
});
window.addEventListener('hashchange', showLab);
showLab();
