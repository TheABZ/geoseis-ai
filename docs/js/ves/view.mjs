import { chartDownloads, downloadCsv, attachTooltip, axes, chartWidth, format, legend, marker, pathLine, rangeControl, responsivePlot, SVG, svgView } from '../plot.mjs';
import { darZarrouk } from './dar-zarrouk.mjs';
import { curveType, forward } from './forward.mjs';
import { sensitivity } from './analysis.mjs';
import { fitScore, logResidual, logRms, MODEL_BOUNDS } from './inversion.mjs';
import { vesCsv } from '../csv.mjs';
import { fieldExample, parseFieldData, sounding, vesPresets } from './presets.mjs';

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

function linkedModel(params) {
  const read = (key, [low, high]) => {
    const values = params.get(key)?.split(',').map(Number) ?? [];
    return values.every(v => v >= low && v <= high) ? values : [];
  };
  const resistivities = read('rho', MODEL_BOUNDS.resistivity);
  const thicknesses = read('h', MODEL_BOUNDS.thickness);
  if (resistivities.length >= 2 && resistivities.length <= 4 && thicknesses.length === resistivities.length - 1) {
    return { resistivities, thicknesses };
  }
}

export function mountVes(panel, params = new URLSearchParams()) {
  panel.innerHTML = `
    <div class="workbench">
      <aside class="controls" aria-label="VES controls">
        <section class="panel" data-segment="01" data-subject="Survey">
          <details class="segment-guide" open>
            <summary data-step="1"><h2>Survey mode &amp; sounding data</h2></summary>
            <p><strong>Forward modeling</strong> computes apparent resistivity ρₐ from the layers you specify. In the <strong>inversion sandbox</strong>, adjust those layers to fit synthetic or measured data. With depth, resistivity dips (H), peaks (K), rises (A) or falls (Q), and paired letters describe successive groups of three layers.</p>
          </details>
          <div class="modes" role="group" aria-label="Survey mode">
            <button type="button" id="forward-mode" aria-pressed="false"><svg class="icon" aria-hidden="true"><use href="#wave"/></svg>Forward Modeling</button>
            <button type="button" id="inversion-mode" aria-pressed="true"><svg class="icon" aria-hidden="true"><use href="#fit"/></svg>Inversion Sandbox</button>
          </div>
          <div class="option-grid">
            <label class="field-label">Electrode array<select class="select" id="ves-array">
              <option value="schlumberger">Schlumberger</option><option value="wenner">Wenner α</option>
            </select></label>
            <label class="field-label inverse">Sounding source<select class="select" id="ves-preset"></select></label>
          </div>
          <p id="array-note" class="survey-hint"></p>
          <div class="inverse" id="field-editor" hidden>
            <label class="field-label" for="field-input"><span id="input-spacing"></span> (m) and apparent resistivity (Ω·m)</label>
            <p class="hint" id="field-help">Paste readings separated by commas or tabs, one row per spacing. For weighted fitting, add a third column with the relative standard uncertainty (%) of every reading.</p>
            <textarea id="field-input" rows="6" spellcheck="false" aria-describedby="field-help field-error"></textarea>
            <p id="field-error" role="alert" class="status" data-error="true"></p>
            <div class="toolbar">
              <button id="apply-field" class="button" type="button">Apply data</button>
              <button id="close-field" class="button" type="button">Cancel</button>
            </div>
            <p class="hint">Measurements stay in this tab. Model links exclude field data.</p>
          </div>
          <button id="edit-field" class="button inverse" type="button" hidden>Edit field data</button>
          <dl class="metrics fit-metrics">
            <div><dt>Curve type <span>ρ₁…ρₙ</span></dt><dd id="ves-type" class="key"></dd><dd id="curve-meaning" class="hint"></dd></div>
            <div class="inverse"><dt><b id="rms-label">Log RMS</b> <span>ε</span></dt><dd id="ves-rms"></dd><dd class="hint">Lower means a closer fit</dd></div>
          </dl>
          <div class="option-grid inverse">
            <label class="field-label">Loss function<select class="select" id="ves-loss">
              <option value="squared">Least squares</option><option value="huber">Huber · robust</option>
            </select></label>
            <label class="field-label">Starting models<select class="select" id="ves-starts">
              <option value="1">Current model</option><option value="4">Compare four</option>
            </select></label>
          </div>
          <p id="huber-note" class="survey-hint inverse" hidden>Huber score <strong id="huber-score"></strong> · Errors beyond ±0.05 log units have linear cost. Log RMS still includes every reading.</p>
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
          <p class="survey-hint inverse" id="hold-help">Check Hold to keep a value fixed during auto-inversion. You can still edit it manually.</p>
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
            <p>Increasing the electrode spacing <strong id="guide-spacing"></strong> sends current deeper, so deeper layers contribute more to ρₐ. Both axes are logarithmic. <span class="inverse">Compare the predicted line with the observed points at each spacing to see where the model misses the target.</span></p>
          </details>
          <div class="plot-tools">
            <div class="legend" id="ves-legend"></div>
            <div class="plot-actions">
              <label class="check inverse"><input id="reveal-true-model" type="checkbox"> Reveal True Model</label>
              <button class="button csv" type="button" id="ves-csv">Export CSV</button>
            </div>
          </div>
          <div class="chart-host" id="ves-plot"></div>
          <div class="panel-note"><span id="array-name"></span><span id="spacing-count"></span><span id="data-origin" class="inverse"></span><span class="scale-tag">Log–log</span></div>
        </section>
        <section class="panel visual-panel" data-segment="04" data-subject="Model diagnostics">
          <details class="segment-guide" open>
            <summary><h2>Geological column<span class="inverse"> &amp; inversion misfit</span></h2></summary>
            <p>Depth increases downward, and the basal half-space stays open because the model assumes it extends indefinitely. For finite layers, Dar Zarrouk conductance <strong>S = Σ hᵢ/ρᵢ</strong> can indicate how well cover protects an aquifer, while resistance <strong>T = Σ hᵢρᵢ</strong> can approximate transmissivity with local calibration. <span class="inverse">The Web Worker fits the model, and the graph tracks the lowest value of the selected objective at each iteration.</span></p>
          </details>
          <div id="fit-comparison" class="inverse" hidden>
            <h3>Starting model comparison</h3>
            <p class="survey-hint">Select a result to inspect its layers and convergence. Similar scores can hide different layer models. Values run from the surface down.</p>
            <div id="fit-list"></div>
          </div>
          <details id="residuals" class="survey-drawer inverse" open>
            <summary>Signed residuals <span id="residual-summary"></span></summary>
            <div class="residual-body">
              <p class="survey-hint">Positive values mean the model predicts too high. Each point shows log₁₀(predicted / observed) before weighting.</p>
              <div class="chart-host" id="residual-plot"></div>
            </div>
          </details>
          <details class="survey-drawer" id="sensitivity">
            <summary>Parameter sensitivity <span id="sensitivity-peak"></span></summary>
            <div class="residual-body">
              <label class="field-label">Layer parameter<select id="sensitivity-parameter" class="select"></select></label>
              <p class="survey-hint">A slope of −0.5 means increasing this parameter by 1% locally reduces apparent resistivity by about 0.5%, with other values fixed. Sensitivity alone cannot establish uniqueness.</p>
              <p id="sensitivity-error" class="status" data-error="true"></p>
              <div id="sensitivity-plot" class="chart-host"></div>
            </div>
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
  const fieldEditor = get('field-editor');
  const input = get('field-input');
  const initialPreset = Number(params.get('target'));
  let preset = vesPresets[initialPreset] ?? vesPresets[0];
  const geometry = get('ves-array');
  const loss = get('ves-loss');
  const starts = get('ves-starts');
  if (params.get('array') === 'wenner') geometry.value = 'wenner';
  if (params.get('loss') === 'huber') loss.value = 'huber';
  if (params.get('starts') === '4') starts.value = '4';
  const wenner = () => geometry.value === 'wenner';
  const spacingName = () => wenner() ? 'a' : 'AB/2';
  const axisLabel = () => wenner() ? 'Wenner spacing a (m)' : 'Electrode half-spacing AB/2 (m)';
  const scoreLabel = () => loss.value === 'huber' ? 'Huber score' : get('rms-label').textContent;
  const parameterSelect = get('sensitivity-parameter');
  const sensitivityPlot = get('sensitivity-plot');
  let data = sounding(preset, geometry.value);
  let model = linkedModel(params) ?? startingModel(preset.model.resistivities.length);
  const flags = params.get('fixed') ?? '';
  let fixed = Array.from({ length: model.resistivities.length * 2 - 1 }, (_, i) =>
    flags.length === model.resistivities.length * 2 - 1 && /^[01]+$/.test(flags) && flags[i] === '1');
  let history = [];
  let fitting = true;
  let worker;
  let historyFrame;
  const manualMessage = 'Adjust the layers manually or run auto-inversion.';
  presetSelect.replaceChildren(...vesPresets.map((item, i) => new Option(item.name, i)),
    new Option('Custom Field Data', 'custom'));
  presetSelect.value = vesPresets.indexOf(preset);
  input.value = fieldExample.replace('AB/2', spacingName());
  reveal.checked = params.get('truth') === '1';
  layerSelect.value = model.resistivities.length;

  const curveDownloads = chartDownloads(plot, 'Apparent resistivity sounding', get('ves-legend'),
    () => [fitting ? get('data-origin').textContent : 'Forward model']);
  const residualPlot = get('residual-plot');
  chartDownloads(residualPlot, 'Signed VES residuals', null, () => ['log₁₀(predicted / observed), before weighting']);
  chartDownloads(column, 'Depth-scaled geological column');
  const sensitivityDownloads = chartDownloads(sensitivityPlot, 'VES parameter sensitivity', null,
    () => [parameterSelect.selectedOptions[0].text, get('array-name').textContent]);
  const fitDownloads = chartDownloads(histories, 'Inversion misfit');
  get('ves-csv').addEventListener('click', () => {
    downloadCsv('ves-sounding.csv', vesCsv(model, {
      ...(fitting ? data : { spacings: data.spacings }), array: geometry.value, loss: loss.value,
    }));
  });

  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = error;
  }

  function clearFits() {
    history = [];
    get('fit-comparison').hidden = true;
    get('fit-list').replaceChildren();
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
    if (!fieldEditor.hidden) closeEditor();
    if (worker) {
      stop();
      clearFits();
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

  for (const control of [geometry, loss, starts]) {
    control.addEventListener('change', () => {
      stop();
      clearFits();
      if (control === geometry) {
        if (preset) data = sounding(preset, geometry.value);
        if (input.value === fieldExample || input.value === fieldExample.replace('AB/2', 'a')) {
          input.value = fieldExample.replace('AB/2', spacingName());
        }
      }
      message('');
      render();
    });
  }

  function parameter(label, bounds, value, change, index) {
    const row = rangeControl(label, bounds, value, change, {
      logarithmic: true, precision: 0.1, exact: fixed[index],
    });
    const hold = document.createElement('label');
    hold.className = 'check inverse hold';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = fixed[index];
    box.setAttribute('aria-label', 'Hold ' + label);
    box.setAttribute('aria-describedby', 'hold-help');
    box.addEventListener('change', () => {
      stop();
      clearFits();
      fixed[index] = box.checked;
      if (box.checked) {
        // The previous inversion may have produced a rounded display value.
        row.querySelector('.number').value = [...model.resistivities, ...model.thicknesses][index];
      }
      message(manualMessage);
      render();
    });
    hold.append(box, 'Hold');
    row.querySelector('.field-label').append(hold);
    return row;
  }

  function renderControls() {
    const editor = get('layer-editor');
    const selectedParameter = parameterSelect.selectedOptions[0]?.text;
    const names = [...model.resistivities.map((_, i) => `Layer ${i + 1} · resistivity`),
      ...model.thicknesses.map((_, i) => `Layer ${i + 1} · thickness`)];
    parameterSelect.replaceChildren(...names.map((label, i) => new Option(label, i)));
    parameterSelect.selectedIndex = Math.max(0, names.indexOf(selectedParameter));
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
        clearFits();
        model[property][i] = value;
        message(fitting ? manualMessage : '');
        render();
      };
      layer.append(heading, parameter(`L${i + 1} Resistivity (Ω·m)`, MODEL_BOUNDS.resistivity,
        rho, value => update('resistivities', value), i));
      if (i < model.thicknesses.length) {
        layer.append(parameter(`L${i + 1} Thickness (m)`, MODEL_BOUNDS.thickness,
          model.thicknesses[i], value => update('thicknesses', value), model.resistivities.length + i));
      }
      return layer;
    }));
  }

  function renderResiduals(predicted, xDomain) {
    const residuals = predicted.map((value, i) => logResidual(value, data.observed[i]));
    const worst = residuals.reduce((k, r, i) => Math.abs(r) > Math.abs(residuals[k]) ? i : k, 0);
    const peak = residuals[worst];
    get('residual-summary').textContent = `Largest miss ${peak > 0 ? '+' : ''}${peak.toFixed(4)} at ${format(data.spacings[worst])} m`;
    const limit = Math.max(0.01, Math.abs(peak) * 1.15);
    const chart = axes({
      width: chartWidth(residualPlot), height: 194, xDomain, logX: true, yDomain: [-limit, limit],
      xLabel: axisLabel(), yLabel: 'Log₁₀ residual', label: 'Signed VES residuals by spacing',
    });
    const zero = chart.y(0);
    pathLine(chart.svg, [[chart.left, zero], [chart.right, zero]], 'axis-line');
    residuals.forEach((value, i) => {
      const x = chart.x(data.spacings[i]), y = chart.y(value);
      const series = value < 0 ? 'reflected' : 'direct';
      pathLine(chart.svg, [[x, zero], [x, y]], series);
      marker(chart.svg, x, y, 'arrival ' + series, `${spacingName()} ${format(data.spacings[i])} m · ${value.toFixed(5)}`, 3.5);
    });
    residualPlot.replaceChildren(chart.svg);
  }

  function renderSensitivity() {
    if (!get('sensitivity').open) return;
    sensitivityDownloads.hidden = true;
    get('sensitivity-error').textContent = '';
    get('sensitivity-peak').textContent = '';
    const { spacings } = data;
    try {
      const values = sensitivity(model, spacings, geometry.value, parameterSelect.selectedIndex);
      const peak = values.reduce((k, v, i) => Math.abs(v) > Math.abs(values[k]) ? i : k, 0);
      const limit = Math.max(0.01, Math.abs(values[peak]) * 1.15);
      const chart = axes({
        width: chartWidth(sensitivityPlot), height: 225, logX: true,
        xDomain: spacingDomain(), yDomain: [-limit, limit],
        xLabel: axisLabel(), yLabel: 'Log slope', label: 'Local sensitivity of apparent resistivity',
      });
      pathLine(chart.svg, [[chart.left, chart.y(0)], [chart.right, chart.y(0)]], 'axis-line');
      const points = values.map((v, i) => [chart.x(spacings[i]), chart.y(v)]);
      pathLine(chart.svg, points, 'predicted');
      points.forEach((xy, i) => marker(chart.svg, ...xy, 'arrival direct',
        `${spacingName()} ${format(spacings[i])} m · ${values[i].toFixed(4)}`, 3));
      sensitivityPlot.replaceChildren(chart.svg);
      get('sensitivity-peak').textContent = `Peak ${values[peak].toFixed(3)} at ${format(spacings[peak])} m`;
      sensitivityDownloads.hidden = false;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      sensitivityPlot.replaceChildren();
      get('sensitivity-error').textContent = error.message;
    }
  }
  parameterSelect.addEventListener('change', renderSensitivity);
  get('sensitivity').addEventListener('toggle', renderSensitivity);
  responsivePlot(sensitivityPlot, renderSensitivity);

  function spacingDomain() {
    return [Math.max(Number.MIN_VALUE, data.spacings[0] / 1.1), Math.min(Number.MAX_VALUE, data.spacings.at(-1) * 1.1)];
  }

  function renderCurve() {
    get('array-name').textContent = wenner() ? 'Wenner α array' : 'Schlumberger array';
    get('guide-spacing').textContent = get('input-spacing').textContent = spacingName();
    get('array-note').textContent = (wenner() ? 'a is the spacing between adjacent electrodes.' :
      'AB/2 is half the current electrode separation.') +
      (!preset && fitting ? ' Changing array reinterprets the first column without converting it.' : '');
    get('huber-note').hidden = loss.value !== 'huber';
    get('huber-score').textContent = '—';
    const { spacings, observed } = data;
    // Sample the transform between irregular field offsets for the plotted
    // line only. The fit and CSV use exactly the measured offsets.
    const first = Math.log10(spacings[0]);
    const span = Math.log10(spacings.at(-1)) - first;
    const lineSpacings = preset ? spacings : Array.from(new Set([
      ...spacings, ...Array.from({ length: 99 }, (_, i) => 10 ** (first + span * (i + 1) / 100)),
    ])).sort((a, b) => a - b);
    get('spacing-count').textContent = spacings.length + ' readings';
    get('data-origin').textContent = preset ? '2.5% Gaussian noise' : 'Custom field data';
    reveal.parentElement.hidden = !preset;
    get('rms-label').textContent = data.uncertainty ? 'Weighted log RMS' : 'Log RMS';
    let predicted, line;
    try {
      line = forward(model, lineSpacings, geometry.value);
      predicted = preset ? line : forward(model, spacings, geometry.value);
      get('ves-rms').textContent = fitting ? logRms(predicted, observed, data.uncertainty).toFixed(4) : '—';
      if (fitting && loss.value === 'huber') {
        get('huber-score').textContent = fitScore(predicted, observed, data.uncertainty, loss.value).toFixed(4);
      }
      run.disabled = Boolean(worker) || !fieldEditor.hidden || fixed.every(Boolean);
      if (fitting && fieldEditor.hidden && fixed.every(Boolean)) message('Release at least one parameter to run auto-inversion.');
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      get('ves-rms').textContent = '—';
      message(error.message, true);
      run.disabled = true;
    }
    get('residuals').hidden = !predicted;
    get('ves-csv').disabled = !predicted || !fieldEditor.hidden;
    curveDownloads.hidden = !predicted && !fitting;
    if (curveDownloads.hidden) {
      plot.replaceChildren();
      get('ves-legend').replaceChildren();
      return;
    }
    const truth = fitting && preset && reveal.checked ? forward(preset.model, spacings, geometry.value) : null;
    const values = [...(fitting ? observed : []), ...(line ?? []), ...(truth ?? [])];
    const lower = values.reduce((a, b) => Math.min(a, b));
    const upper = values.reduce((a, b) => Math.max(a, b));
    const divisor = Math.max(1.14, 10 ** ((Math.log10(upper) - Math.log10(lower)) * 0.09));
    const xDomain = spacingDomain();
    if (predicted && fitting) renderResiduals(predicted, xDomain);
    const chart = axes({
      width: chartWidth(plot), height: 354, xDomain,
      yDomain: [Math.max(Number.MIN_VALUE, lower / divisor), Math.min(Number.MAX_VALUE, upper * divisor)],
      log: true, xLabel: axisLabel(), yLabel: 'Apparent resistivity (Ω·m)',
      label: 'Log-log VES sounding curve',
    });
    plot.replaceChildren(chart.svg);
    const tooltip = attachTooltip(plot);
    const points = (series, offsets = spacings) => series.map((value, i) => [chart.x(offsets[i]), chart.y(value)]);
    if (truth) pathLine(chart.svg, points(truth), 'truth');
    if (predicted) pathLine(chart.svg, points(line, lineSpacings), 'predicted');
    const samples = fitting ? observed : predicted;
    points(samples).forEach(([x, y], i) => {
      const label = `${spacingName()} ${format(spacings[i])} m` +
        (fitting ? `\nObserved ${format(observed[i])} Ω·m` : '') +
        (fitting && data.uncertainty ? `\nUncertainty ${format(data.uncertainty[i])}%` : '') +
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
    const showTruth = fitting && preset && reveal.checked;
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
    fitDownloads.hidden = !history.length;
    if (!history.length) {
      histories.innerHTML = `<div class="empty-chart">
        <svg class="icon" aria-hidden="true"><use href="#fit"/></svg>
        <strong>Awaiting inversion</strong>
        <span>Run auto-inversion to track the objective by iteration.</span></div>`;
      return;
    }
    const chart = axes({
      width: chartWidth(histories), height: 220, xDomain: [0, Math.max(1, history.length - 1)],
      yDomain: [0, Math.max(0.001, history[0] * 1.08)], xLabel: 'Iteration', yLabel: scoreLabel(),
      label: 'Inversion misfit by iteration',
    });
    const points = history.map((value, i) => [chart.x(i), chart.y(value)]);
    pathLine(chart.svg, points, 'history');
    marker(chart.svg, ...points.at(-1), 'arrival direct', scoreLabel() + ' ' + history.at(-1).toFixed(4));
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
    renderSensitivity();
    renderHistory();
  }

  function reset(count) {
    stop();
    model = startingModel(count);
    fixed = Array(count * 2 - 1).fill(false);
    clearFits();
    layerSelect.value = count;
    message(fitting ? manualMessage : '');
    renderControls();
    render();
  }

  // Edit a draft separately from the plotted observations. Never fit a
  // previous target while a new survey is waiting for validation.
  function closeEditor() {
    fieldEditor.hidden = true;
    get('field-error').textContent = '';
    get('edit-field').hidden = Boolean(preset);
    presetSelect.value = preset ? vesPresets.indexOf(preset) : 'custom';
  }

  function editField() {
    if (worker) {
      stop();
      clearFits();
      renderHistory();
    }
    fieldEditor.hidden = false;
    get('edit-field').hidden = true;
    run.disabled = true;
    get('ves-csv').disabled = true;
    message('Apply the data to replace the plotted sounding.');
    input.focus();
  }

  get('edit-field').addEventListener('click', editField);
  get('close-field').addEventListener('click', () => {
    closeEditor();
    message('');
    renderCurve();
  });
  get('apply-field').addEventListener('click', () => {
    try {
      data = parseFieldData(input.value, geometry.value);
    } catch (error) {
      get('field-error').textContent = error.message;
      return;
    }
    preset = null;
    reveal.checked = false;
    closeEditor();
    clearFits();
    message(`Loaded ${data.spacings.length} readings. ${manualMessage}`);
    render();
  });

  presetSelect.addEventListener('change', () => {
    if (presetSelect.value === 'custom') return editField();
    preset = vesPresets[Number(presetSelect.value)];
    closeEditor();
    data = sounding(preset, geometry.value);
    reveal.checked = false;
    reset(preset.model.resistivities.length);
  });
  layerSelect.addEventListener('change', () => reset(Number(layerSelect.value)));
  get('reset-ves').addEventListener('click', () => reset(Number(layerSelect.value)));
  reveal.addEventListener('change', () => { renderCurve(); renderColumn(); });
  cancel.addEventListener('click', () => {
    stop();
    clearFits();
    renderHistory();
    message('Inversion canceled. Continue with the current trial model.');
  });
  function displayFits(fits) {
    const list = get('fit-list');
    const describe = m => `ρ (Ω·m) ${m.resistivities.map(format).join(' / ')} · h (m) ${m.thicknesses.map(format).join(' / ')}`;
    function selectFit(fit) {
      model = structuredClone(fit.model);
      history = fit.history;
      for (const button of list.children) {
        button.setAttribute('aria-pressed', String(Number(button.value) === fit.index));
      }
      renderControls();
      render();
      const comparison = fits.length > 1 ? ` Showing start ${fit.index + 1} of ${fits.length}. Compare results in Segment 04.` : '';
      message(`Fit ${fit.converged ? 'converged' : 'reached the iteration limit'} after ${history.length - 1} iterations. ${scoreLabel()} ${fit.score.toFixed(4)}.${comparison}`);
    }
    if (fits.length > 1) {
      get('fit-comparison').hidden = false;
      for (const fit of fits) {
        const button = document.createElement('button');
        button.type = 'button';
        button.value = fit.index;
        button.disabled = Boolean(fit.error);
        const detail = document.createElement('span');
        const rms = loss.value === 'huber' ? ` · ${get('rms-label').textContent} ${fit.rms?.toFixed(5)}` : '';
        button.textContent = `Start ${fit.index + 1} · ` + (fit.error ??
          `${scoreLabel()} ${fit.score?.toFixed(5)}${rms} · ${fit.converged ? 'Converged' : 'Limit'}`);
        detail.textContent = 'Initial ' + describe(fit.start) + (fit.model ? '\nFit ' + describe(fit.model) : '');
        button.append(detail);
        button.addEventListener('click', () => selectFit(fit));
        list.append(button);
      }
    }
    selectFit(fits[0]);
  }

  run.addEventListener('click', () => {
    clearFits();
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
        if (!result.iteration) {
          history = [];
          message(`Fitting starting model ${result.index + 1} of ${starts.value}…`);
        }
        history.push(result.score);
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
      displayFits(result.fits);
    };
    worker.onerror = () => {
      stop();
      message('The inversion worker could not start. Serve the site over HTTP.', true);
    };
    worker.postMessage({ ...data, model, fixed, array: geometry.value, loss: loss.value, starts: Number(starts.value) });
  });
  responsivePlot(plot, renderCurve);
  responsivePlot(residualPlot, renderCurve);
  responsivePlot(column, renderColumn);
  responsivePlot(histories, renderHistory);
  renderControls();
  if (params.get('mode') === 'forward') setMode(false);
  else render();

  if (params.get('target') === 'field' && !fitting) {
    message('This link includes the layer model only. To fit measurements, choose Inversion Sandbox and select Custom Field Data.');
  }

  return () => ({
    array: geometry.value, loss: loss.value, starts: starts.value,
    rho: model.resistivities.join(','),
    h: model.thicknesses.join(','),
    mode: fitting && preset ? 'fit' : 'forward',
    target: preset ? vesPresets.indexOf(preset) : 'field',
    ...(fixed.some(Boolean) ? { fixed: fixed.map(Number).join('') } : {}),
    truth: reveal.checked ? 1 : 0,
  });
}
