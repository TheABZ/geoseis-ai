import { attachTooltip, axes, chartWidth, format, legend, marker, pathLine, rangeControl, responsivePlot, SVG, svgView } from '../plot.mjs';
import { darZarrouk } from './dar-zarrouk.mjs';
import { curveType, forward } from './forward.mjs';
import { logRms, MODEL_BOUNDS } from './inversion.mjs';
import { sounding, vesPresets } from './presets.mjs';

const colors = ['#aa7850', '#497d91', '#786b9d', '#498c7c'];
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
    <header class="lab-heading">
      <h1>1D Vertical Electrical Sounding</h1>
      <p>Model a layered earth and fit a synthetic Schlumberger sounding.</p>
    </header>
    <div class="workbench">
      <aside class="controls" aria-label="VES controls">
        <div class="panel">
          <div class="panel-title">
            <h2>Earth model</h2>
            <label class="field-label layer-choice">Layers<select class="select" id="ves-layers"><option>2</option><option>3</option><option>4</option></select></label>
          </div>
          <label class="field-label">Synthetic sounding<select class="select" id="ves-preset"></select></label>
          <div id="layer-editor" class="layer-editor"></div>
          <div class="action-row"><button class="button" id="reset-ves" type="button">Reset model</button></div>
        </div>
        <div class="panel">
          <div class="panel-title"><h2>Model diagnostics</h2></div>
          <dl class="metrics">
            <div><dt>Curve type</dt><dd id="ves-type" class="key"></dd></div>
            <div><dt>Log RMS</dt><dd id="ves-rms" class="key"></dd></div>
            <div><dt>Conductance S</dt><dd id="ves-s"></dd></div>
            <div><dt>Resistance T</dt><dd id="ves-t"></dd></div>
          </dl>
          <div class="action-row">
            <button id="run-inversion" class="button primary" type="button">Run auto-inversion</button>
            <button id="cancel-inversion" class="button" type="button" hidden>Cancel</button>
          </div>
          <label class="check"><input id="reveal-true-model" type="checkbox"> Reveal True Model</label>
          <p id="ves-status" class="status" role="status">Adjust layers to fit the observations, or run auto-inversion.</p>
        </div>
      </aside>
      <div class="visuals">
        <div class="panel visual-panel">
          <div class="panel-title"><h2>Sounding curve</h2><div class="legend" id="ves-legend"></div></div>
          <div class="chart-host" id="ves-plot"></div>
          <p class="panel-note">Ideal Schlumberger geometry · synthetic observations with 2.5% Gaussian noise</p>
        </div>
        <div class="visual-pair">
          <div class="panel visual-panel">
            <div class="panel-title"><h2>Geological column</h2></div>
            <div class="chart-host" id="ves-column"></div>
          </div>
          <div class="panel visual-panel">
            <div class="panel-title"><h2>Misfit convergence</h2></div>
            <div class="chart-host" id="ves-history"></div>
          </div>
        </div>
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
  let worker;
  let historyFrame;
  const manualMessage = 'Adjust layers to fit the observations, or run auto-inversion.';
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
        message(manualMessage);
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
    const all = [...observed];
    let predicted;
    try {
      predicted = forward(model, spacings);
      all.push(...predicted);
      get('ves-rms').textContent = logRms(predicted, observed).toFixed(4);
      run.disabled = Boolean(worker);
    } catch (error) {
      get('ves-rms').textContent = '—';
      message(error.message, true);
      run.disabled = true;
    }
    const truth = reveal.checked ? forward(preset.model, spacings) : null;
    if (truth) all.push(...truth);
    const lower = Math.min(...all);
    const upper = Math.max(...all);
    const divisor = Math.max(1.14, (upper / lower) ** 0.09);
    const chart = axes({
      width: chartWidth(plot), height: 343, xDomain: [0.93, 650], yDomain: [lower / divisor, upper * divisor],
      log: true, xLabel: 'Electrode half-spacing AB/2 (m)', yLabel: 'Apparent resistivity (Ω·m)',
      label: 'Log-log VES sounding curve',
    });
    plot.replaceChildren(chart.svg);
    const tooltip = attachTooltip(plot);
    const points = series => series.map((value, i) => [chart.x(spacings[i]), chart.y(value)]);
    if (truth) pathLine(chart.svg, points(truth), 'truth');
    if (predicted) pathLine(chart.svg, points(predicted), 'predicted');
    points(observed).forEach(([x, y], i) => {
      const label = `AB/2 ${format(spacings[i])} m\nObserved ${format(observed[i])} Ω·m` +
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
      ['observed', 'Observed'], ['predicted', 'Predicted'],
      ...(truth ? [['truth', 'True response']] : []),
    ]);
  }

  function renderColumn() {
    const width = chartWidth(column);
    const svg = svgView(width, 220, reveal.checked ? 'Trial and true geological columns' : 'Geological column');
    const maxDepth = Math.max(totalDepth(model), reveal.checked ? totalDepth(preset.model) : 0) * 1.32;
    const y = depth => 33 + 148 * depth / maxDepth;
    const groups = reveal.checked ? [[model, 'Trial model'], [preset.model, 'True model']] : [[model, 'Trial model']];
    const startX = maxDepth >= 100 ? 61 : 54;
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
        const rect = SVG('rect', { x, y: y(top), width: w, height, fill: colors[i], opacity: 0.74 });
        const material = g === 1 ? preset.materials[i] : `Layer ${i + 1}`;
        rect.append(SVG('title', {}, `${material}: ${format(rho)} Ω·m${half ? ', half-space' : `, ${format(group.thicknesses[i])} m thick`}`));
        svg.append(rect);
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
        <svg viewBox="0 0 200 72" aria-hidden="true"><path d="M8 10V63H193M8 25H193M8 44H193M52 10V63M99 10V63M146 10V63" class="grid-line" fill="none"/>
        </svg>Run auto-inversion to plot the log RMS at each iteration.</div>`;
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
    get('ves-type').textContent = curveType(model.resistivities);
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
    message(manualMessage);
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
