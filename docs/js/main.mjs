/** @author Gabriel Chiazor Unomah (THEABZBRAND) */
import { mountVes } from './ves/view.mjs';
import { mountSeismic } from './seismic/view.mjs';

const modules = { ves: mountVes, seismic: mountSeismic };
const names = Object.keys(modules);
const mounted = new Map();
const initialLab = names.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'ves';
const tabs = names.map(name => document.querySelector('#tab-' + name));

const toggle = document.getElementById('guide-toggle');
const workflow = document.querySelector('.workflow');
let guidesShown = true;

function updateGuideState(shown) {
  guidesShown = shown;
  toggle.setAttribute('aria-pressed', String(shown));
  document.getElementById('guide-state').textContent = shown ? 'Show' : 'Hide';
}

toggle.addEventListener('click', () => {
  updateGuideState(!guidesShown);
  for (const guide of document.querySelectorAll('.segment-guide')) guide.open = guidesShown;
});

function prepareSegments(panel) {
  for (const card of panel.querySelectorAll('[data-segment]')) {
    const guide = card.querySelector('.segment-guide');
    const summary = guide.querySelector('summary');
    const title = summary.querySelector('h2');
    const number = card.dataset.segment;
    title.id = panel.id + '-heading-' + number;
    card.setAttribute('aria-labelledby', title.id);
    summary.insertAdjacentHTML('afterbegin',
      `<span class="segment-label">Segment ${number} <i>·</i> ${card.dataset.subject}</span>
       <span class="guide-button">Guide <svg class="icon" aria-hidden="true"><use href="#chevron"/></svg></span>`);
    guide.open = guidesShown;
    guide.addEventListener('toggle', () => {
      if (!panel.hidden) updateGuideState(Boolean(panel.querySelector('.segment-guide[open]')));
    });
  }
}

// The numbered steps provide shortcuts without replacing the module URL hash.
workflow.querySelectorAll('button').forEach((button, i) => {
  button.addEventListener('click', () => {
    const panel = document.querySelector('[role="tabpanel"]:not([hidden])');
    const target = i === 2 && panel.classList.contains('forward-only')
      ? panel.querySelector('[data-segment="04"] summary')
      : panel.querySelector(`[data-step="${i + 1}"]`);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  });
});

function updateWorkflow() {
  const fitting = document.documentElement.dataset.lab === 'ves' &&
    !document.getElementById('panel-ves').classList.contains('forward-only');
  document.getElementById('workflow-action').textContent = fitting ? 'Fit' : 'Diagnose';
}

document.getElementById('panel-ves').addEventListener('click', event => {
  if (event.target.closest('.modes')) updateWorkflow();
});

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
      const params = new URLSearchParams(name === initialLab ? location.search : '');
      mounted.set(name, modules[name](panel, params));
      prepareSegments(panel);
    }
  });
  updateWorkflow();
  updateGuideState(Boolean(document.querySelector('[role="tabpanel"]:not([hidden]) .segment-guide[open]')));
}

document.querySelector('.tabs').addEventListener('keydown', event => {
  const index = tabs.indexOf(event.target);
  if (index === -1 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : 1 - index;
  location.hash = names[next];
  tabs[next].focus();
});
const result = document.getElementById('share-result');
let dismiss;
document.getElementById('copy-model').addEventListener('click', async () => {
  const lab = document.documentElement.dataset.lab;
  const state = mounted.get(lab)();
  const url = new URL(location.href);
  url.search = new URLSearchParams(state);
  url.hash = lab;
  const fallback = result.querySelector('input');
  const status = result.querySelector('span');
  clearTimeout(dismiss);
  fallback.hidden = true;
  result.hidden = false;
  const privacy = state.target === 'field' ? ' Field readings are excluded. The link opens Forward Modeling.' : '';
  try {
    await navigator.clipboard.writeText(url.href);
    status.textContent = 'Model link copied.' + privacy;
    dismiss = setTimeout(() => { result.hidden = true; }, 4500);
  } catch {
    status.textContent = 'Copy this model link.' + privacy;
    fallback.value = url.href;
    fallback.hidden = false;
    fallback.select();
  }
});
document.addEventListener('click', event => {
  if (!event.target.closest('.share-model')) result.hidden = true;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') result.hidden = true;
});

window.addEventListener('hashchange', showLab);
showLab();
