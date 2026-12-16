import { attachTooltip, axes, chartWidth, format, legend, marker, pathLine, rangeControl, responsivePlot, SVG } from '../plot.mjs';
import { seismicPresets } from './presets.mjs';
import { solveRays } from './rays.mjs';

const branches = [['direct', 'Direct'], ['reflected', 'Reflected'], ['head', 'Head wave']];
const SIZE = 24;
const milliseconds = t => t * 1000;
const display = (value, unit) => Number.isFinite(value) ? format(value) + ' ' + unit : '—';

export function mountSeismic(panel) {
  panel.innerHTML = `
    <header class="lab-heading">
      <h1>2D Seismic Refraction &amp; Ray Tracer</h1>
      <p>Trace P-wave paths through two horizontal layers and inspect their arrival times.</p>
    </header>
    <div class="workbench">
      <aside class="controls" aria-label="Seismic controls">
        <div class="panel">
          <div class="panel-title"><h2>Velocity model</h2></div>
          <label class="field-label">Geological preset<select class="select" id="seismic-preset"></select></label>
          <div id="seismic-inputs" class="layer-editor"></div>
        </div>
        <div class="panel">
          <div class="panel-title"><h2>Refraction diagnostics</h2></div>
          <dl class="metrics">
            <div><dt>Critical angle</dt><dd id="critical-angle"></dd></div>
            <div><dt>Critical distance</dt><dd id="critical-distance"></dd></div>
            <div><dt>Intercept time</dt><dd id="intercept-time"></dd></div>
            <div><dt>Crossover distance</dt><dd id="crossover-distance" class="key"></dd></div>
          </dl>
          <p id="seismic-notice" class="notice" role="status" hidden></p>
        </div>
        <div class="panel">
          <div class="panel-title"><h2>Receiver arrivals</h2></div>
          <label class="field-label">Receiver offset<select class="select" id="receiver-select"></select></label>
          <dl class="metrics receiver-metrics">
            <div><dt>Direct</dt><dd id="direct-time"></dd></div>
            <div><dt>Reflected</dt><dd id="reflected-time"></dd></div>
            <div><dt>Head wave</dt><dd id="head-time"></dd></div>
            <div><dt>First arrival</dt><dd id="first-time" class="key"></dd></div>
          </dl>
        </div>
      </aside>
      <div class="visuals">
        <div class="panel visual-panel">
          <div class="panel-title"><h2>Subsurface ray paths</h2><div class="legend" id="section-legend"></div></div>
          <div class="chart-host" id="ray-section"></div>
          <p class="panel-note">Hover or select a surface receiver to inspect its ray paths and arrivals.</p>
        </div>
        <div class="panel visual-panel">
          <div class="panel-title"><h2>Time–distance curve</h2><div class="legend" id="travel-legend"></div></div>
          <div class="chart-host" id="travel-plot"></div>
        </div>
      </div>
    </div>`;

  const get = id => panel.querySelector('#' + id);
  const preset = get('seismic-preset');
  const section = get('ray-section');
  const travel = get('travel-plot');
  const select = get('receiver-select');
  const notice = get('seismic-notice');
  let model = { ...seismicPresets[0] };
  let solver = solveRays(model);
  let selected = 19;
  let hovered = null;
  let renderSectionSelection;
  let renderTravelSelection;
  const offset = i => model.spread * (i + 1) / SIZE;
  const offsets = () => Array.from({ length: SIZE }, (_, i) => offset(i));
  preset.replaceChildren(...seismicPresets.map((item, i) => new Option(item.name, i)));

  function updateSelection() {
    const index = hovered ?? selected;
    const x = offset(index);
    const arrivals = solver.at(x);
    select.value = String(index);
    get('direct-time').textContent = display(milliseconds(arrivals.direct.time), 'ms');
    get('reflected-time').textContent = display(milliseconds(arrivals.reflected.time), 'ms');
    get('head-time').textContent = display(milliseconds(arrivals.head?.time), 'ms');
    get('first-time').textContent = arrivals.first === 'direct' ? 'Direct' : 'Head wave';
    renderSectionSelection?.(x, arrivals, index);
    renderTravelSelection?.(x, arrivals, index);
  }

  function decorateReceiver(dot, i, tooltip, label) {
    function enter() {
      hovered = i;
      updateSelection();
      tooltip.show(dot, label);
    }
    function leave() {
      hovered = null;
      tooltip.hide();
      updateSelection();
    }
    function choose() {
      selected = i;
      updateSelection();
    }
    dot.setAttribute('role', 'button');
    dot.addEventListener('pointerenter', enter);
    dot.addEventListener('pointerleave', leave);
    dot.addEventListener('focus', enter);
    dot.addEventListener('blur', leave);
    dot.addEventListener('click', choose);
    dot.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose();
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const next = event.key === 'ArrowLeft' ? dot.previousElementSibling : dot.nextElementSibling;
        next?.focus();
      }
    });
  }

  function highlight(dots, index) {
    dots.forEach((dot, i) => {
      dot.classList.toggle('selected', i === index);
      dot.setAttribute('aria-pressed', String(i === selected));
      dot.setAttribute('tabindex', i === selected ? '0' : '-1');
    });
  }

  function renderSection() {
    const chart = axes({
      width: chartWidth(section), height: 270, xDomain: [0, model.spread], yDomain: [0, model.h * 1.64],
      xLabel: 'Source–receiver offset (m)', yLabel: 'Depth (m)', depthDown: true, label: 'Two-layer seismic ray paths',
    });
    const { svg, x, y, left, right, top, bottom } = chart;
    const interfaceY = y(model.h);
    svg.prepend(
      SVG('rect', { x: left, y: top, width: right - left, height: interfaceY - top, fill: '#23374b' }),
      SVG('rect', { x: left, y: interfaceY, width: right - left, height: bottom - interfaceY, fill: '#263c3c' }),
    );
    pathLine(svg, [[left, interfaceY], [right, interfaceY]], 'axis-line');
    svg.append(
      SVG('text', { x: left + 12, y: top + 23, class: 'section-label' }, `Upper layer · ${format(model.v1)} m/s`),
      SVG('text', { x: left + 12, y: interfaceY + 22, class: 'section-label' }, `Half-space · ${format(model.v2)} m/s`),
    );
    const rays = SVG('g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    const receivers = SVG('g');
    svg.append(rays, receivers);
    marker(svg, x(0), y(0), 'source', 'Source at zero offset', 5);
    section.replaceChildren(svg);
    const tooltip = attachTooltip(section);
    const dots = offsets().map((value, i) => {
      const label = `Receiver ${i + 1} · ${format(value)} m`;
      const dot = marker(receivers, x(value), y(0), 'receiver', label, chartWidth(section) < 440 ? 4 : 5);
      decorateReceiver(dot, i, tooltip, label);
      return dot;
    });
    renderSectionSelection = (_, arrivals, index) => {
      rays.replaceChildren();
      for (const [key] of [...branches].reverse()) {
        if (arrivals[key]) pathLine(rays, arrivals[key].points.map(([offset, depth]) => [x(offset), y(depth)]), key);
      }
      highlight(dots, index);
    };
    updateSelection();
  }

  function renderTravel() {
    const { critical } = solver;
    const dotsOnBranches = [critical?.distance, critical?.crossover]
      .filter(value => Number.isFinite(value) && value <= model.spread);
    const samples = [...Array.from({ length: 121 }, (_, i) => i * model.spread / 120), ...dotsOnBranches].sort((a, b) => a - b);
    const largestTime = solver.at(model.spread).reflected.time;
    const chart = axes({
      width: chartWidth(travel), height: 330, xDomain: [0, model.spread],
      yDomain: [0, milliseconds(largestTime) * 1.08], xLabel: 'Source–receiver offset (m)',
      yLabel: 'Travel time (ms)', label: 'Time–distance arrivals and first-arrival envelope',
    });
    const { svg, x, y, top, bottom } = chart;
    const sampled = samples.map(offset => [offset, solver.at(offset)]);
    const timeY = seconds => y(milliseconds(seconds));
    const available = critical && critical.distance <= model.spread ? branches : branches.slice(0, 2);
    const travelItems = [...available, ['first', 'First arrival']];
    if (critical) {
      const visible = Math.min(critical.distance, model.spread);
      pathLine(svg, [[x(0), timeY(critical.interceptTime)], [x(visible), timeY(critical.interceptTime + visible / model.v2)]], 'intercept');
      marker(svg, x(0), timeY(critical.interceptTime), 'arrival intercept',
        'Intercept time ' + display(milliseconds(critical.interceptTime), 'ms'));
      for (const [value, kind, label] of [
        [critical.distance, 'critical-guide', 'Critical distance'],
        [critical.crossover, 'crossover-guide', 'Crossover distance'],
      ]) {
        if (value > model.spread) continue;
        const line = pathLine(svg, [[x(value), top], [x(value), bottom]], kind);
        line.append(SVG('title', {}, label + ' ' + display(value, 'm')));
        travelItems.push([kind, label]);
      }
    }
    pathLine(svg, sampled.map(([offset, times]) => [x(offset), timeY(times[times.first].time)]), 'first');
    for (const [key] of available) {
      pathLine(svg, sampled.map(([offset, times]) => times[key] ? [x(offset), timeY(times[key].time)] : null), key);
    }
    const arrivals = SVG('g', { 'pointer-events': 'none' });
    const receivers = SVG('g');
    svg.append(arrivals, receivers);
    travel.replaceChildren(svg);
    legend(get('travel-legend'), travelItems);
    const tooltip = attachTooltip(travel);
    const dots = offsets().map((value, i) => {
      const times = solver.at(value);
      const label = [`Receiver ${i + 1} · ${format(value)} m`,
        ...branches.filter(([key]) => times[key]).map(([key, name]) =>
          name + ' ' + display(milliseconds(times[key].time), 'ms'))].join('\n');
      const dot = marker(receivers, x(value), timeY(times.direct.time), 'receiver', label, 4);
      decorateReceiver(dot, i, tooltip, label);
      return dot;
    });
    renderTravelSelection = (value, times, index) => {
      arrivals.replaceChildren();
      pathLine(arrivals, [[x(value), top], [x(value), bottom]], 'receiver-guide');
      for (const [key, name] of branches) {
        if (times[key]) marker(arrivals, x(value), timeY(times[key].time), 'arrival ' + key, name + ' arrival', 6);
      }
      highlight(dots, index);
    };
    updateSelection();
  }

  function refresh() {
    hovered = null;
    solver = solveRays(model);
    const { critical } = solver;
    legend(get('section-legend'), critical && critical.distance <= model.spread ? branches : branches.slice(0, 2));
    get('critical-angle').textContent = display(critical?.angle * 180 / Math.PI, '°');
    get('critical-distance').textContent = display(critical?.distance, 'm');
    get('intercept-time').textContent = display(milliseconds(critical?.interceptTime), 'ms');
    get('crossover-distance').textContent = display(critical?.crossover, 'm');
    notice.textContent = !critical ? 'No critically refracted head wave for v₂ ≤ v₁.' :
      critical.crossover > model.spread ? 'Crossover lies outside the receiver spread. Increase the maximum offset to see the head wave become the first arrival.' : '';
    notice.hidden = !notice.textContent;
    select.replaceChildren(...offsets().map((value, i) => new Option(`R${i + 1} · ${format(value)} m`, i)));
    renderSection();
    renderTravel();
  }

  function renderControls() {
    const fields = [
      ['v1', 'Upper velocity v₁ (m/s)', [200, 6500], 10],
      ['v2', 'Lower velocity v₂ (m/s)', [200, 6500], 10],
      ['h', 'Interface depth (m)', [1, 1200], 1],
      ['spread', 'Maximum offset (m)', [20, 10000], 10],
    ];
    get('seismic-inputs').replaceChildren(...fields.map(([key, label, bounds, precision]) =>
      rangeControl(label, bounds, model[key], value => {
        model[key] = value;
        refresh();
      }, { logarithmic: key === 'spread', precision })));
  }

  preset.addEventListener('change', () => {
    model = { ...seismicPresets[Number(preset.value)] };
    renderControls();
    refresh();
  });
  select.addEventListener('change', () => {
    selected = Number(select.value);
    hovered = null;
    updateSelection();
  });
  responsivePlot(section, () => {
    hovered = null;
    renderSection();
  });
  responsivePlot(travel, () => {
    hovered = null;
    renderTravel();
  });
  renderControls();
  refresh();
}
