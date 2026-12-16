import { attachTooltip, axes, chartWidth, format, legend, marker, pathLine, rangeControl, responsivePlot, SVG, svgView } from '../plot.mjs';
import { darZarrouk } from './dar-zarrouk.mjs';
import { curveType, forward } from './forward.mjs';
import { logRms, MODEL_BOUNDS } from './inversion.mjs';
import { sounding, vesPresets } from './presets.mjs';

const colors = ['#e6a45d', '#62abef', '#ad93ed', '#55c8af'];
const trends = { H: 'Dip', K: 'Peak', A: 'Rise', Q: 'Fall' };

function describeCurve(type) {
  if (type === 'Flat') return 'Uniform resistivity';
  if (type === 'Rising' || type === 'Falling') return type + ' with depth';
  if (type.includes('–')) return 'Adjacent layers match';
  return [...type].map(letter => trends[letter]).join(' → ') + ' with depth';
}
const totalDepth = model => model.thicknesses.reduce((sum, thickness) => sum + thickness, 0);

function startingModel(layerCount) {
  const resistivities = {
    2: [105, 420],
    3: [125, 65, 420],
    4: [125, 205, 75, 480],
  };
  return { resistivities: [...resistivities[layerCount]], thicknesses: [9, 24, 32].slice(0, layerCount - 1) };
}

export function mountVes(panel) {
  panel.innerHTML = `
    <div class="workbench">
      <aside class="controls" aria-label="VES controls">
        <section class="panel" data-segment="01" data-subject="Survey">
          <details class="segment-guide" open>
            <summary data-step="1"><h2>Survey mode &amp; synthetic target</h2></summary>
            <p><strong>Forward modeling</strong> computes apparent resistivity ρₐ from the layers you specify. In the <strong>inversion sandbox</strong>, adjust those layers to fit noisy synthetic observations. With depth, resistivity dips (H), peaks (K), rises (A) or falls (Q), and paired letters describe successive groups of three layers.</p>
          </details>
          <div class="modes" role="group" aria-label="Survey mode">
            <button type="button" id="forward-mode" aria-pressed="false"><svg class="icon" aria-hidden="true"><use href="#wave"/></svg>Forward Modeling</button>
            <button type="button" id="inversion-mode" aria-pressed="true"><svg class="icon" aria-hidden="true"><use href="#fit"/></svg>Inversion Sandbox</button>
          </div>
          <label class="field-label inverse">Synthetic sounding<select class="select" id="ves-preset"></select></label>
          <dl class="metrics fit-metrics">
            <div><dt>Curve type <span>ρ₁…ρₙ</span></dt><dd id="ves-type" class="key"></dd><dd id="curve-meaning" class="hint"></dd></div>
            <div class="inverse"><dt>Log RMS <span>ε</span></dt><dd id="ves-rms"></dd><dd class="hint">Lower means a closer fit</dd></div>
          </dl>
          <div class="action-row inverse" tabindex="-1" data-step="3">
            <button id="run-inversion" class="button primary" type="button"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" d="M6 4v16l13-8z"/></svg>Run auto-inversion</button>
            <button id="cancel-inversion" class="button" type="button" hidden>Cancel</button>
          </div>
          <p id="ves-status" class="status" role="status"></p>
        </section>
        <section class="panel" data-segment="02" data-subject="Layer model">
          <details class="segment-guide" open>
            <summary><h2>Subsurface layer editor</h2></summary>
            <p>True resistivity ρᵢ (Ω·m) describes how strongly each layer opposes current. Thickness hᵢ (m) sets the depth to the next interface, so changing it shifts the response along the spacing axis.</p>
          </details>
          <div class="toolbar">
            <label class="field-label layer-choice">Layers<select class="select" id="ves-layers"><option>2</option><option>3</option><option>4</option></select></label>
            <button class="button" id="reset-ves" type="button"><svg class="icon" aria-hidden="true"><use href="#reset"/></svg>Reset model</button>
          </div>
          <div id="layer-editor" class="layer-editor"></div>
          <div class="lithology">
            <h3>Typical resistivity ranges <span>Ω·m</span></h3>
            <p>Clay or saline water <b>&lt; 20</b></p>
            <p>Weathered or fractured aquifer <b>50–300</b></p>
            <p>Fresh crystalline basement <b>&gt; 1,000</b></p>
            <small>Ranges overlap. Resistivity alone cannot identify a rock type.</small>
          </div>
        </section>
      </aside>
      <div class="visuals">
        <section class="panel visual-panel" data-segment="03" data-subject="Sounding">
          <details class="segment-guide" open>
            <summary data-step="2"><h2>Apparent resistivity sounding curve</h2></summary>
            <p>Increasing the current electrode half-spacing <strong>AB/2</strong> sends current deeper, so deeper layers contribute more to ρₐ. Both axes are logarithmic. <span class="inverse">Compare the predicted line with the observed points at each spacing to see where the model misses the target.</span></p>
          </details>
          <div class="plot-tools">
            <div class="legend" id="ves-legend"></div>
            <label class="check inverse"><input id="reveal-true-model" type="checkbox"> Reveal True Model</label>
          </div>
          <div class="chart-host" id="ves-plot"></div>
          <div class="panel-note"><span>Schlumberger array</span><span id="spacing-count"></span><span class="inverse">2.5% Gaussian noise</span><span class="scale-tag">Log–log</span></div>
        </section>
        <section class="panel visual-panel" data-segment="04" data-subject="Model diagnostics">
          <details class="segment-guide" open>
            <summary><h2>Geological column<span class="inverse"> &amp; inversion misfit</span></h2></summary>
            <p>Depth increases downward, and the basal half-space stays open because the model assumes it extends indefinitely. For finite layers, Dar Zarrouk conductance <strong>S = Σ hᵢ/ρᵢ</strong> can indicate how well cover protects an aquifer, while resistance <strong>T = Σ hᵢρᵢ</strong> can approximate transmissivity with local calibration. <span class="inverse">The Web Worker fits the model, and the graph tracks the lowest log RMS at each iteration.</span></p>
          </details>
          <div class="visual-pair">
            <div><h3>Depth-scaled column</h3><div class="chart-host" id="ves-column"></div></div>
            <div class="inverse"><h3>Misfit convergence</h3><div class="chart-host" id="ves-history"></div></div>
          </div>
          <dl class="metrics">
            <div><dt>Longitudinal conductance <span>S</span></dt><dd id="ves-s"></dd><dd class="hint">Ease of current flow along the layers</dd></div>
            <div><dt>Transverse resistance <span>T</span></dt><dd id="ves-t"></dd><dd class="hint">Opposition to current across layers</dd></div>
          </dl>
        </section>
      </div>
    </div>`;

  const get = id => panel.querySelector('#' + id);
  const presetSelect = get('ves-preset');
  const layerSelect = get('ves-layers');
  const reveal = get('reveal-true-model');
  const plot = get('ves-plot');
  const column = get('ves-column');
  const histories = get('ves-history');
  const status = get('ves-status');
  const run = get('run-inversion');
  const cancel = get('cancel-inversion');
  let preset = vesPresets[0];
  let data = sounding(preset);
  let model = startingModel(3);
  let history = [];
  let fitting = true;
  let worker;
  let historyFrame;
  const manualMessage = 'Adjust the layers manually or run auto-inversion.';
  get('spacing-count').textContent = data.spacings.length + ' spacings';
  presetSelect.replaceChildren(...vesPresets.map((item, i) => new Option(item.name, i)));
  layerSelect.value = model.resistivities.length;

  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = error;
  }

  function stop() {
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    }
    worker = undefined;
    run.disabled = false;
    cancel.hidden = true;
  }

  // Both modes use the same model so switching views preserves manual edits.
  function setMode(inversion) {
    if (fitting === inversion) return;
    if (worker) {
      stop();
      history = [];
    }
    fitting = inversion;
    panel.classList.toggle('forward-only', !fitting);
    get('forward-mode').setAttribute('aria-pressed', String(!fitting));
    get('inversion-mode').setAttribute('aria-pressed', String(fitting));
    message('');
    render();
  }
  get('forward-mode').addEventListener('click', () => setMode(false));
  get('inversion-mode').addEventListener('click', () => setMode(true));

  function renderControls() {
    const editor = get('layer-editor');
    editor.replaceChildren(...model.resistivities.map((rho, i) => {
      const layer = document.createElement('div');
      layer.className = 'layer';
      const heading = document.createElement('div');
      heading.className = 'layer-heading';
      const key = document.createElement('span');
      key.className = 'layer-key';
      key.style.background = colors[i];
      heading.append(key, document.createTextNode(`Layer ${i + 1}`));
      if (i === model.thicknesses.length) {
        const label = document.createElement('small');
        label.textContent = 'Half-space';
        heading.append(label);
      }
      const update = (property, value) => {
        stop();
        history = [];
        model[property][i] = value;
        message(fitting ? manualMessage : '');
        render();
      };
      layer.append(heading, rangeControl(`L${i + 1} Resistivity (Ω·m)`, MODEL_BOUNDS.resistivity,
        rho, value => update('resistivities', value), { logarithmic: true, precision: 0.1 }));
      if (i < model.thicknesses.length) {
        layer.append(rangeControl(`L${i + 1} Thickness (m)`, MODEL_BOUNDS.thickness,
          model.thicknesses[i], value => update('thicknesses', value), { logarithmic: true, precision: 0.1 }));
      }
      return layer;
    }));
  }

  function renderCurve() {
    const { spacings, observed } = data;
    const all = fitting ? [...observed] : [];
    let predicted;
    try {
      predicted = forward(model, spacings);
      all.push(...predicted);
      get('ves-rms').textContent = fitting ? logRms(predicted, observed).toFixed(4) : '—';
      run.disabled = Boolean(worker);
    } catch (error) {
      get('ves-rms').textContent = '—';
      message(error.message, true);
      run.disabled = true;
    }
    if (!all.length) {
      plot.replaceChildren();
      get('ves-legend').replaceChildren();
      return;
    }
    const truth = fitting && reveal.checked ? forward(preset.model, spacings) : null;
    if (truth) all.push(...truth);
    const lower = Math.min(...all);
    const upper = Math.max(...all);
    const divisor = Math.max(1.14, (upper / lower) ** 0.09);
    const chart = axes({
      width: chartWidth(plot), height: 354, xDomain: [0.93, 650], yDomain: [lower / divisor, upper * divisor],
      log: true, xLabel: 'Electrode half-spacing AB/2 (m)', yLabel: 'Apparent resistivity (Ω·m)',
      label: 'Log-log VES sounding curve',
    });
    plot.replaceChildren(chart.svg);
    const tooltip = attachTooltip(plot);
    const points = series => series.map((value, i) => [chart.x(spacings[i]), chart.y(value)]);
    if (truth) pathLine(chart.svg, points(truth), 'truth');
    if (predicted) pathLine(chart.svg, points(predicted), 'predicted');
    const samples = fitting ? observed : predicted;
    points(samples).forEach(([x, y], i) => {
      const label = `AB/2 ${format(spacings[i])} m` +
        (fitting ? `\nObserved ${format(observed[i])} Ω·m` : '') +
        (predicted ? `\nPredicted ${format(predicted[i])} Ω·m` : '');
      const dot = marker(chart.svg, x, y, 'observation', label);
      dot.setAttribute('tabindex', i === 0 ? '0' : '-1');
      dot.addEventListener('pointerenter', () => tooltip.show(dot, label));
      dot.addEventListener('pointerleave', tooltip.hide);
      dot.addEventListener('focus', () => tooltip.show(dot, label));
      dot.addEventListener('blur', tooltip.hide);
      dot.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const next = event.key === 'ArrowRight' ? dot.nextElementSibling : dot.previousElementSibling;
        if (!next?.classList.contains('observation')) return;
        event.preventDefault();
        dot.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      });
    });
    legend(get('ves-legend'), [
      ...(fitting ? [['observed', 'Observed']] : []),
      ...(predicted ? [['predicted', 'Predicted']] : []),
      ...(truth ? [['truth', 'True response']] : []),
    ]);
  }

  function renderColumn() {
    const showTruth = fitting && reveal.checked;
    const width = chartWidth(column);
    const svg = svgView(width, 220, showTruth ? 'Trial and true geological columns' : 'Geological column');
    const maxDepth = Math.max(totalDepth(model), showTruth ? totalDepth(preset.model) : 0) * 1.32;
    const y = depth => 33 + 148 * depth / maxDepth;
    const groups = showTruth ? [[model, 'Trial model'], [preset.model, 'True model']] : [[model, fitting ? 'Trial model' : 'Layer model']];
    const startX = 65;
    const hatch = SVG('pattern', { id: 'strata', width: 8, height: 8, patternUnits: 'userSpaceOnUse' });
    hatch.append(SVG('path', { d: 'M0 8L8 0', stroke: '#101d32', opacity: .18 }));
    svg.append(hatch);
    const groupWidth = (width - startX - 6) / groups.length;
    svg.append(SVG('text', { x: startX - 10, y: 19, 'text-anchor': 'end', class: 'column-depth' }, 'Depth'));
    for (let i = 0; i <= 4; i += 1) {
      const depth = i * maxDepth / 4;
      svg.append(SVG('text', { x: startX - 10, y: y(depth) + 4, 'text-anchor': 'end', class: 'column-depth' }, format(depth) + ' m'));
      svg.append(SVG('line', { x1: startX - 5, x2: startX, y1: y(depth), y2: y(depth), class: 'axis-line' }));
    }
    groups.forEach(([group, name], g) => {
      const x = startX + g * groupWidth;
      const w = groupWidth - 7;
      let top = 0;
      svg.append(SVG('text', { x: x + w / 2, y: 19, 'text-anchor': 'middle', class: 'column-label' }, name));
      group.resistivities.forEach((rho, i) => {
        const half = i === group.thicknesses.length;
        const bottom = half ? maxDepth : top + group.thicknesses[i];
        const height = Math.max(0, y(bottom) - y(top));
        const rect = SVG('rect', { x, y: y(top), width: w, height, fill: colors[i], opacity: 0.64 });
        const material = g === 1 ? preset.materials[i] : `Layer ${i + 1}`;
        rect.append(SVG('title', {}, `${material}: ${format(rho)} Ω·m${half ? ', half-space' : `, ${format(group.thicknesses[i])} m thick`}`));
        svg.append(rect);
        if (half) {
          svg.append(SVG('rect', { x, y: y(top), width: w, height, fill: 'url(#strata)', 'pointer-events': 'none' }));
        }
        if (height >= 16) {
          svg.append(SVG('text', {
            x: x + w / 2, y: y(top) + height / 2 + 4, 'text-anchor': 'middle', class: 'column-label',
          }, `${format(rho)} Ω·m`));
        }
        if (half) {
          const end = y(maxDepth);
          pathLine(svg, [[x, end], [x, end + 13], null, [x + w, end], [x + w, end + 13]], 'receiver-guide');
          svg.append(SVG('text', { x: x + w / 2, y: end + 19, 'text-anchor': 'middle', class: 'column-depth' }, '↓ Half-space'));
        }
        top = bottom;
      });
    });
    column.replaceChildren(svg);
  }

  function renderHistory() {
    if (!history.length) {
      histories.innerHTML = `<div class="empty-chart">
        <svg class="icon" aria-hidden="true"><use href="#fit"/></svg>
        <strong>Awaiting inversion</strong>
        <span>Run auto-inversion to track log RMS by iteration.</span></div>`;
      return;
    }
    const chart = axes({
      width: chartWidth(histories), height: 220, xDomain: [0, Math.max(1, history.length - 1)],
      yDomain: [0, Math.max(0.001, history[0] * 1.08)], xLabel: 'Iteration', yLabel: 'Log RMS',
      label: 'Inversion misfit by iteration',
    });
    const points = history.map((value, i) => [chart.x(i), chart.y(value)]);
    pathLine(chart.svg, points, 'history');
    marker(chart.svg, ...points.at(-1), 'arrival direct', 'Latest log RMS ' + history.at(-1).toFixed(4));
    histories.replaceChildren(chart.svg);
  }

  function render() {
    const type = curveType(model.resistivities);
    get('ves-type').textContent = type;
    get('curve-meaning').textContent = describeCurve(type);
    const { S, T } = darZarrouk(model);
    get('ves-s').textContent = format(S) + ' S';
    get('ves-t').textContent = format(T) + ' Ω·m²';
    renderCurve();
    renderColumn();
    renderHistory();
  }

  function reset(count) {
    stop();
    model = startingModel(count);
    history = [];
    layerSelect.value = count;
    message(fitting ? manualMessage : '');
    renderControls();
    render();
  }

  presetSelect.addEventListener('change', () => {
    preset = vesPresets[Number(presetSelect.value)];
    data = sounding(preset);
    reveal.checked = false;
    reset(preset.model.resistivities.length);
  });
  layerSelect.addEventListener('change', () => reset(Number(layerSelect.value)));
  get('reset-ves').addEventListener('click', () => reset(Number(layerSelect.value)));
  reveal.addEventListener('change', () => { renderCurve(); renderColumn(); });
  cancel.addEventListener('click', () => {
    stop();
    history = [];
    renderHistory();
    message('Inversion canceled. Continue with the current trial model.');
  });
  run.addEventListener('click', () => {
    history = [];
    renderHistory();
    try {
      worker = new Worker(new URL('./inversion.worker.mjs', import.meta.url), { type: 'module' });
    } catch (error) {
      message(error.message, true);
      return;
    }
    run.disabled = true;
    cancel.hidden = false;
    message('Fitting the trial model…');
    worker.onmessage = ({ data: result }) => {
      if (result.type === 'progress') {
        history.push(result.rms);
        if (!historyFrame) {
          historyFrame = requestAnimationFrame(() => {
            historyFrame = undefined;
            renderHistory();
          });
        }
        return;
      }
      stop();
      if (result.type === 'error') {
        message(result.message, true);
        return;
      }
      model = result.result.model;
      history = result.result.history;
      renderControls();
      render();
      message(`Fit ${result.result.converged ? 'converged' : 'reached the iteration limit'} after ${history.length - 1} iterations. Log RMS: ${result.result.rms.toFixed(4)}.`);
    };
    worker.onerror = () => {
      stop();
      message('The inversion worker could not start. Serve the site over HTTP.', true);
    };
    worker.postMessage({ ...data, model });
  });
  responsivePlot(plot, renderCurve);
  responsivePlot(column, renderColumn);
  responsivePlot(histories, renderHistory);
  renderControls();
  render();
}
