import { chartDownloads, downloadCsv, attachTooltip, axes, chartWidth, format, legend, marker, pathLine, rangeControl, responsivePlot, SVG } from '../plot.mjs';
import { seismicPresets } from './presets.mjs';
import { comparePicks, parsePicks, parseShots, pickExample, receiverCounts, receiverLayout } from './survey.mjs';
import { pickCsv, seismicCsv } from '../csv.mjs';
import { solveRays } from './rays.mjs';

const branches = [['direct', 'Direct'], ['reflected', 'Reflected'], ['head', 'Head wave']];
const milliseconds = t => t * 1000;
const display = (value, unit) => Number.isFinite(value) ? format(value) + ' ' + unit : '—';

const fields = [
  ['v1', 'Upper velocity v₁ (m/s)', [200, 6500], 10],
  ['v2', 'Lower velocity v₂ (m/s)', [200, 6500], 10],
  ['h', 'Interface depth (m)', [1, 1200], 1],
  ['spread', 'Last geophone x (m)', [20, 10000], 10],
];

export function mountSeismic(panel, params = new URLSearchParams()) {
  panel.innerHTML = `
    <div class="workbench">
      <aside class="controls" aria-label="Seismic controls">
        <section class="panel" data-segment="01" data-subject="Velocity model">
          <details class="segment-guide" open>
            <summary data-step="1"><h2>Velocity model &amp; geophone spread</h2></summary>
            <p>Set P-wave speeds v₁ and v₂ (m/s) above and below the interface at depth h (m). Snell’s law permits a critically refracted head wave only when <strong>v₂ &gt; v₁</strong>. Geophones stay fixed along the line from one spacing past x = 0 to the last geophone. Change the shot to view rays in either direction.</p>
          </details>
          <label class="field-label">Geological preset<select class="select" id="seismic-preset"></select></label>
          <div id="seismic-inputs" class="layer-editor"></div>
          <div class="toolbar spread-tools">
            <label class="field-label receiver-choice">Geophones<select class="select" id="receiver-count"></select></label>
            <span class="interval" id="receiver-spacing"></span>
          </div>
          <div class="shot-controls">
            <label class="field-label" for="shot-list">Shot positions x (m)</label>
            <div class="shot-entry">
              <input id="shot-list" type="text" class="select" aria-describedby="shot-help shot-error">
              <button class="button" id="apply-shots" type="button">Apply shots</button>
            </div>
            <p id="shot-help" class="survey-hint">Separate positions with commas, for example 0, 150, 300. The arrivals CSV includes all shots.</p>
            <p id="shot-error" class="status" data-error="true" role="alert"></p>
            <label class="field-label">Active shot<select class="select" id="active-shot"></select></label>
          </div>
          <p id="receiver-coverage" class="survey-hint"></p>
        </section>
        <section class="panel seismic-diagnostics" data-segment="04" data-subject="Kinematics">
          <details class="segment-guide" open>
            <summary data-step="3"><h2>Refraction diagnostics</h2></summary>
            <p>The critical distance marks where a head wave first becomes possible. It only beats the direct wave beyond the crossover, so a short spread can miss the faster layer in first arrivals. The receiver cards compare travel times at the selected offset.</p>
          </details>
          <p id="seismic-notice" class="notice" role="status" hidden></p>
          <dl class="metrics">
            <div><dt>Critical angle <span>i<sub>c</sub></span></dt><dd id="critical-angle"></dd><dd class="hint">Incidence from the vertical</dd></div>
            <div><dt>Critical distance <span>x<sub>crit</sub></span></dt><dd id="critical-distance"></dd><dd class="hint">First possible head wave</dd></div>
            <div><dt>Intercept time <span>t<sub>i</sub></span></dt><dd id="intercept-time"></dd><dd class="hint">Extrapolated to zero offset</dd></div>
            <div><dt>Crossover distance <span>x<sub>cross</sub></span></dt><dd id="crossover-distance" class="key"></dd><dd class="hint">Direct and head times tie</dd></div>
          </dl>
          <h3 class="arrivals-title">Receiver arrivals <span id="receiver-label"></span></h3>
          <p class="survey-hint" id="receiver-offset"></p>
          <dl class="metrics receiver-metrics">
            <div><dt>Direct <span>t<sub>d</sub></span></dt><dd id="direct-time"></dd><dd class="hint">Surface path</dd></div>
            <div><dt>Reflected <span>t<sub>r</sub></span></dt><dd id="reflected-time"></dd><dd class="hint">Interface return</dd></div>
            <div><dt>Head wave <span>t<sub>h</sub></span></dt><dd id="head-time"></dd><dd class="hint">Critical refraction</dd></div>
            <div><dt>First arrival <span>t<sub>min</sub></span></dt><dd id="first-time" class="key"></dd><dd class="hint">Earliest wave</dd></div>
          </dl>
        </section>
      </aside>
      <div class="visuals">
        <section class="panel visual-panel" data-segment="02" data-subject="Ray geometry">
          <details class="segment-guide" open>
            <summary data-step="2"><h2>Subsurface ray paths</h2></summary>
            <p>The <strong class="direct">direct wave</strong> travels along the surface at v₁. The <strong class="reflected">reflection</strong> bounces off the interface at depth h. The <strong class="head">head wave</strong> reaches the interface at i<sub>c</sub> = arcsin(v₁/v₂), travels along the top of layer 2 at v₂ and returns at the same angle.</p>
          </details>
          <div class="plot-tools">
            <div class="legend" id="section-legend"></div>
            <label class="field-label receiver-choice">Receiver x<select class="select" id="receiver-select"></select></label>
          </div>
          <div class="chart-host" id="ray-section"></div>
          <div class="panel-note velocity-key">
            <span id="upper-label"></span><span id="lower-label"></span>
          </div>
        </section>
        <section class="panel visual-panel" data-segment="03" data-subject="Travel times">
          <details class="segment-guide" open>
            <summary><h2>Time–distance curve</h2></summary>
            <p>This plot folds both directions onto absolute distance from the active shot. The direct and head-wave slopes are 1/v₁ and 1/v₂ in seconds per metre, so flatter lines indicate faster travel. The highlighted first arrival switches to the head wave beyond x<sub>cross</sub>. Select a geophone on either plot to link its paths to the arrival markers below.</p>
          </details>
          <div class="plot-tools">
            <div class="legend" id="travel-legend"></div>
            <button class="button csv" type="button" id="seismic-csv">Export CSV</button>
          </div>
          <div class="chart-host" id="travel-plot"></div>
          <details class="survey-drawer" id="pick-editor">
            <summary>Compare first-arrival picks <span id="pick-summary" role="status"></span></summary>
            <label for="pick-input" class="field-label">Offsets or survey coordinates (m) and picked times (ms)</label>
            <p class="survey-hint" id="pick-help">For a shot at zero, enter offset and time pairs. For multiple shots, start with <code>shot_m,receiver_m,first_arrival_ms</code> and supply three values per line. Use commas or tabs. The plot follows the active shot. The comparison CSV includes all picks. Imported readings stay out of model links.</p>
            <textarea id="pick-input" rows="5" spellcheck="false" aria-describedby="pick-help pick-error"></textarea>
            <p id="pick-error" role="alert" class="status" data-error="true"></p>
            <div class="toolbar">
              <button id="apply-picks" class="button" type="button">Apply picks</button>
              <button id="clear-picks" class="button" type="button" hidden>Clear picks</button>
              <button id="pick-csv" class="button csv" type="button" hidden>Export comparison CSV</button>
            </div>
          </details>
          <p class="survey-hint" id="pick-note" hidden></p>
        </section>
      </div>
    </div>`;

  const get = id => panel.querySelector('#' + id);
  const preset = get('seismic-preset');
  const section = get('ray-section');
  const travel = get('travel-plot');
  const select = get('receiver-select');
  const notice = get('seismic-notice');
  preset.replaceChildren(...seismicPresets.map((item, i) => new Option(item.name, i)));
  if (seismicPresets[Number(params.get('preset'))]) preset.value = Number(params.get('preset'));
  let model = { ...seismicPresets[Number(preset.value)] };
  const linked = Object.fromEntries(fields.map(([key]) => [key, Number(params.get(key))]));
  if (fields.every(([key, , [min, max]]) => linked[key] >= min && linked[key] <= max)) {
    Object.assign(model, linked);
  }
  let solver;
  const count = get('receiver-count');
  count.replaceChildren(...receiverCounts.map(n => new Option(n, n)));
  const linkedCount = Number(params.get('count'));
  const initialCount = receiverCounts.includes(linkedCount) ? linkedCount : 24;
  count.value = initialCount;
  let layout;
  const shotList = get('shot-list');
  const shotSelect = get('active-shot');
  let plannedShots = [0];
  if (params.has('shots')) {
    try { plannedShots = parseShots(params.get('shots')); } catch { /* Ignore malformed links. */ }
  }
  let shots = plannedShots;
  const linkedShot = params.has('shot') ? Number(params.get('shot')) : NaN;
  let shot = plannedShots.includes(linkedShot) ? linkedShot : plannedShots[0];
  shotList.value = plannedShots.join(', ');
  let surveyPicks = [];
  let picks = [];
  let comparison = null;
  const receiver = Number(params.get('receiver'));
  let selected = Number.isInteger(receiver) && receiver >= 1 && receiver <= initialCount
    ? receiver - 1 : Math.min(19, initialCount - 1);
  let hovered = null;
  let renderSectionSelection;
  let renderTravelSelection;
  const modelCaption = () => [
    `v₁ = ${format(model.v1)} m/s  ·  v₂ = ${format(model.v2)} m/s`,
    `Depth ${format(model.h)} m  ·  ${get('receiver-label').textContent}`,
    `Shot x = ${format(shot)} m · Offset ${format(layout.offsets[hovered ?? selected])} m`,
  ];
  chartDownloads(section, 'Subsurface ray paths', get('section-legend'), modelCaption);
  chartDownloads(travel, 'Time–distance curve', get('travel-legend'), () => [
    ...modelCaption(), ...(comparison ? [get('pick-summary').textContent] : []),
  ]);
  function updateShots() {
    shots = [...new Set([...plannedShots, ...surveyPicks.map(pick => pick.shot ?? 0)])];
    if (!shots.includes(shot)) shot = shots[0];
    shotSelect.replaceChildren(...shots.map(x => new Option(`x = ${x} m`, x)));
    shotSelect.value = String(shot);
    refresh();
  }
  get('apply-shots').addEventListener('click', () => {
    try {
      plannedShots = parseShots(shotList.value);
    } catch (error) {
      get('shot-error').textContent = error.message;
      return;
    }
    get('shot-error').textContent = '';
    shotList.value = plannedShots.join(', ');
    shot = plannedShots[0];
    updateShots();
  });
  shotSelect.addEventListener('change', () => {
    shot = Number(shotSelect.value);
    refresh();
  });
  get('seismic-csv').addEventListener('click', () => {
    downloadCsv('seismic-arrivals.csv', seismicCsv(model, layout.positions, shots));
  });

  get('pick-input').value = pickExample;
  get('pick-input').addEventListener('input', () => {
    get('pick-error').textContent = '';
    get('pick-csv').disabled = true;
  });
  get('apply-picks').addEventListener('click', () => {
    try {
      surveyPicks = parsePicks(get('pick-input').value);
      shot = surveyPicks[0].shot ?? 0;
    } catch (error) {
      get('pick-error').textContent = error.message;
      return;
    }
    get('pick-error').textContent = '';
    get('pick-csv').disabled = false;
    updateShots();
  });
  get('clear-picks').addEventListener('click', () => {
    surveyPicks = [];
    get('pick-input').value = '';
    get('pick-error').textContent = '';
    updateShots();
  });
  get('pick-csv').addEventListener('click', () => {
    downloadCsv('seismic-picks.csv', pickCsv(model, comparePicks(solver, surveyPicks)));
  });
  count.addEventListener('change', () => {
    const fraction = (selected + 1) / layout.offsets.length;
    selected = Math.max(0, Math.round(fraction * Number(count.value)) - 1);
    refresh();
  });

  function updateSelection() {
    const index = hovered ?? selected;
    const x = layout.offsets[index];
    const arrivals = solver.between(shot, layout.positions[index]);
    select.value = String(index);
    get('receiver-label').textContent = select.selectedOptions[0].text;
    get('receiver-offset').textContent = `Shot x = ${format(shot)} m · Offset ${format(x)} m`;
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
      width: chartWidth(section), height: 270, xDomain: [Math.min(0, shot), Math.max(model.spread, shot)], yDomain: [0, model.h * 1.64],
      xLabel: 'Position along line (m)', yLabel: 'Depth (m)', depthDown: true, label: 'Two-layer seismic ray paths',
    });
    const { svg, x, y, left, right, top, bottom } = chart;
    const interfaceY = y(model.h);
    svg.prepend(
      SVG('rect', { x: left, y: top, width: right - left, height: interfaceY - top, class: 'upper-layer' }),
      SVG('rect', { x: left, y: interfaceY, width: right - left, height: bottom - interfaceY, class: 'lower-layer' }),
    );
    pathLine(svg, [[left, interfaceY], [right, interfaceY]], 'axis-line');
    // Keep the layer key outside the ray field at every receiver offset.
    get('upper-label').textContent = `Upper layer · ${format(model.v1)} m/s`;
    get('lower-label').textContent = `Half-space · ${format(model.v2)} m/s`;
    const rays = SVG('g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
    const receivers = SVG('g');
    svg.append(rays);
    const source = marker(svg, x(shot), y(0), 'source', `Shot x = ${format(shot)} m`, 7);
    source.setAttribute('pointer-events', 'none');
    svg.append(receivers);
    section.replaceChildren(svg);
    const tooltip = attachTooltip(section);
    const dots = layout.positions.map((value, i) => {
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
    // Pick locations need not coincide with synthetic receivers.
    const extent = Math.max(layout.maxOffset, picks.at(-1)?.offset ?? 0);
    const dotsOnBranches = [critical?.distance, critical?.crossover]
      .filter(value => Number.isFinite(value) && value <= extent);
    const samples = [...Array.from({ length: 121 }, (_, i) => i * extent / 120), ...dotsOnBranches].sort((a, b) => a - b);
    const largestTime = picks.reduce((max, pick) => Math.max(max, pick.observed),
      milliseconds(solver.at(extent).reflected.time));
    const chart = axes({
      width: chartWidth(travel), height: 330, xDomain: [0, extent],
      yDomain: [0, largestTime * 1.08], xLabel: 'Source–receiver offset (m)',
      yLabel: 'Travel time (ms)', label: 'Time–distance arrivals and first-arrival envelope',
    });
    const { svg, x, y, top, bottom } = chart;
    const sampled = samples.map(offset => [offset, solver.at(offset)]);
    const timeY = seconds => y(milliseconds(seconds));
    const available = critical && critical.distance <= extent ? branches : branches.slice(0, 2);
    const travelItems = [...available, ['first', 'First arrival']];
    if (critical) {
      const visible = Math.min(critical.distance, extent);
      pathLine(svg, [[x(0), timeY(critical.interceptTime)], [x(visible), timeY(critical.interceptTime + visible / model.v2)]], 'intercept');
      marker(svg, x(0), timeY(critical.interceptTime), 'arrival intercept',
        'Intercept time ' + display(milliseconds(critical.interceptTime), 'ms'));
      for (const [value, kind, label] of [
        [critical.distance, 'critical-guide', 'Critical distance'],
        [critical.crossover, 'crossover-guide', 'Crossover distance'],
      ]) {
        if (value > extent) continue;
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
    if (comparison) {
      travelItems.push(['pick', 'Measured pick']);
      for (const { offset, observed, residual } of comparison.rows) {
        const label = `${format(offset)} m · Pick ${format(observed)} ms · Predicted − picked ${format(residual)} ms`;
        marker(svg, x(offset), y(observed), 'pick', label, 6);
      }
    }
    travel.replaceChildren(svg);
    legend(get('travel-legend'), travelItems);
    const tooltip = attachTooltip(travel);
    const dots = layout.offsets.map((value, i) => {
      const times = solver.at(value);
      const label = [`R${i + 1} · x ${format(layout.positions[i])} m · offset ${format(value)} m`,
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
    layout = receiverLayout(model.spread, Number(count.value), critical, shot);
    get('receiver-spacing').textContent = format(layout.spacing) + ' m spacing';
    get('receiver-coverage').textContent = critical
      ? `${layout.beyond} of ${count.value} geophones lie beyond crossover and record the head wave first.`
      : 'No head-wave coverage at these velocities.';
    picks = surveyPicks.filter(pick => (pick.shot ?? 0) === shot);
    comparison = comparePicks(solver, picks);
    get('pick-summary').textContent = comparison ? `${picks.length} ${picks.length === 1 ? 'pick' : 'picks'} · RMS ${format(comparison.rms)} ms` : '';
    get('clear-picks').hidden = get('pick-csv').hidden = !surveyPicks.length;
    get('pick-note').hidden = !surveyPicks.length;
    get('pick-note').textContent = (comparison ? 'Residual = predicted − picked time.' :
      'No picks for this shot. Select an imported shot to see its picks.') +
      (picks.at(-1)?.offset > layout.maxOffset ? ' The offset axis extends beyond the receiver spread to include all picks.' : '');
    legend(get('section-legend'), critical && critical.distance <= layout.maxOffset ? branches : branches.slice(0, 2));
    get('critical-angle').textContent = display(critical?.angle * 180 / Math.PI, '°');
    get('critical-distance').textContent = display(critical?.distance, 'm');
    get('intercept-time').textContent = display(milliseconds(critical?.interceptTime), 'ms');
    get('crossover-distance').textContent = display(critical?.crossover, 'm');
    notice.textContent = !critical ? 'No critically refracted head wave for v₂ ≤ v₁.' :
      critical.crossover > layout.maxOffset ? 'Crossover lies outside the receiver spread. The direct wave arrives first at every geophone.' : '';
    notice.hidden = !notice.textContent;
    select.replaceChildren(...layout.positions.map((value, i) => new Option(`R${i + 1} · ${format(value)} m`, i)));
    renderSection();
    renderTravel();
  }

  function renderControls() {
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
  updateShots();

  return () => ({
    shots: plannedShots.join(','), shot: plannedShots.includes(shot) ? shot : plannedShots[0],
    preset: preset.value, v1: model.v1, v2: model.v2, h: model.h,
    spread: model.spread, count: count.value, receiver: selected + 1,
  });
}
