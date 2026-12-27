const svgNamespace = 'http://www.w3.org/2000/svg';
const numberFormat = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

export const format = value => numberFormat.format(value);
export const SVG = (tag, attributes = {}, label) => {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (label !== undefined) node.textContent = label;
  return node;
};

export function svgView(width, height, label) {
  return SVG('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'group',
    'aria-label': label,
    class: 'plot-svg',
  });
}

export function pathLine(parent, points, className) {
  let start = true;
  const path = points.map(point => {
    if (!point) {
      start = true;
      return '';
    }
    const command = start ? 'M' : 'L';
    start = false;
    return command + point.map(value => value.toFixed(3)).join(' ');
  }).join(' ');
  const node = SVG('path', { d: path, class: className });
  parent.append(node);
  return node;
}

export function marker(parent, x, y, className, label, radius = 4) {
  const node = SVG('circle', { cx: x, cy: y, r: radius, class: className });
  if (label) {
    node.append(SVG('title', {}, label));
    node.setAttribute('aria-label', label);
  }
  parent.append(node);
  return node;
}

function linearTicks([min, max], count) {
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find(factor => factor * power >= raw) * power;
  const ticks = [];
  for (let i = Math.ceil(min / step); i * step <= max + step * 1e-9; i += 1) {
    ticks.push({ value: i * step, major: true });
  }
  return ticks;
}

function logTicks([min, max], count) {
  if (max / min < 3) return linearTicks([min, max], count);
  const lo = Math.floor(Math.log10(min));
  const hi = Math.ceil(Math.log10(max));
  const all = [];
  const stride = Math.max(1, Math.ceil((Math.log10(max) - Math.log10(min)) / count));
  for (let exponent = lo; exponent <= hi; exponent += stride) {
    for (const factor of stride === 1 ? [1, 2, 5] : [1]) {
      const value = factor * 10 ** exponent;
      if (value >= min && value <= max) all.push({ value, major: factor === 1 || hi - lo <= 1 });
    }
  }
  return all.filter(tick => tick.major).length < 3 && all.length <= count + 2
    ? all.map(tick => ({ ...tick, major: true })) : all;
}

export function axes({ width = 880, height = 350, xDomain, yDomain, xLabel, yLabel, log = false, logX = log, depthDown = false, label }) {
  const svg = svgView(width, height, label);
  const left = 72, right = width - 26, top = 20, bottom = height - 56;
  const scale = ([min, max], from, to, transform) => value =>
    from + (to - from) * (transform(value) - transform(min)) / (transform(max) - transform(min));
  const x = scale(xDomain, left, right, logX ? Math.log10 : Number);
  const y = scale(yDomain, depthDown ? top : bottom, depthDown ? bottom : top, log ? Math.log10 : Number);
  function addTicks(domain, count, orientation, measure) {
    const logarithmic = orientation === 'x' ? logX : log;
    const ticks = logarithmic ? logTicks(domain, count) : linearTicks(domain, count);
    for (const { value, major } of ticks) {
      const position = measure(value);
      const across = orientation === 'x';
      const points = across ? { x1: position, x2: position, y1: top, y2: bottom } :
        { x1: left, x2: right, y1: position, y2: position };
      svg.append(SVG('line', { ...points, class: major ? 'grid-line' : 'grid-line minor' }));
      if (major) {
        svg.append(SVG('text', {
          x: across ? position : left - 10,
          y: across ? bottom + 20 : position + 4,
          'text-anchor': across ? 'middle' : 'end', class: 'tick-label',
        }, logarithmic && (value >= 1e5 || value < 0.001) ? value.toExponential(0) : format(value)));
      }
    }
  }
  addTicks(xDomain, width < 500 ? 4 : 7, 'x', x);
  addTicks(yDomain, height < 260 ? 4 : 6, 'y', y);
  svg.append(
    SVG('path', { d: `M${left} ${top}V${bottom}H${right}`, class: 'axis-line' }),
    SVG('text', { x: (left + right) / 2, y: height - 8, 'text-anchor': 'middle', class: 'axis-label' }, xLabel),
    SVG('text', {
      transform: `translate(16 ${(top + bottom) / 2}) rotate(-90)`,
      'text-anchor': 'middle', class: 'axis-label',
    }, yLabel),
  );
  return { svg, x, y, left, right, top, bottom };
}

export function legend(parent, items) {
  parent.replaceChildren(...items.map(([className, label]) => {
    const item = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.className = className;
    item.append(swatch, document.createTextNode(label));
    return item;
  }));
}

/** Accessible hover and focus tooltips for chart markers. */
export function attachTooltip(container) {
  const tip = document.createElement('div');
  tip.className = 'plot-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  container.append(tip);
  return {
    show(target, label) {
      const host = container.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      tip.textContent = label;
      tip.hidden = false;
      const maxLeft = Math.max(4, host.width - tip.offsetWidth - 4);
      tip.style.left = Math.max(4, Math.min(maxLeft, rect.left - host.left + rect.width / 2 + 10)) + 'px';
      tip.style.top = Math.max(0, rect.top - host.top - tip.offsetHeight - 5) + 'px';
    },
    hide() { tip.hidden = true; },
  };
}

// Compact charts at narrow widths keep axis labels legible on phones.
export function responsivePlot(host, render) {
  let previous;
  const observer = new ResizeObserver(() => {
    const width = Math.round(host.clientWidth);
    if (width === previous) return;
    previous = width;
    if (width > 0) render();
  });
  observer.observe(host);
}

export const chartWidth = host => Math.max(275, Math.round(host.clientWidth || 800));

export function rangeControl(label, bounds, value, change, { logarithmic = false, precision = 1, exact = false } = {}) {
  const [min, max] = bounds;
  const row = document.createElement('div');
  row.className = 'control-field';
  const title = document.createElement('span');
  title.className = 'field-label';
  title.textContent = label;
  const range = document.createElement('input');
  range.type = 'range';
  range.setAttribute('aria-label', label + ' slider');
  const number = document.createElement('input');
  number.className = 'number';
  number.type = 'number';
  number.setAttribute('aria-label', label);
  number.min = min;
  number.max = max;
  // Typed values and inversion results can be finer than the slider increment.
  number.step = 'any';
  // An integral number of log steps makes both physical bounds reachable.
  const logSteps = 4000;
  range.min = logarithmic ? 0 : min;
  range.max = logarithmic ? logSteps : max;
  range.step = logarithmic ? 1 : precision;

  const toRange = next => logarithmic ? logSteps * Math.log(next / min) / Math.log(max / min) : next;
  let current = value;
  function paintRange(next) {
    range.setAttribute('aria-valuetext', format(next));
    const fraction = (Number(range.value) - Number(range.min)) / (Number(range.max) - Number(range.min));
    range.style.setProperty('--range-fill', (fraction * 100) + '%');
  }
  function set(next) {
    range.value = toRange(next);
    paintRange(next);
    number.value = next;
  }
  range.addEventListener('input', () => {
    const raw = Number(range.value);
    const physical = logarithmic ? min * (max / min) ** (raw / logSteps) : raw;
    const next = Math.round(physical / precision) * precision;
    current = Math.max(min, Math.min(max, Number(next.toFixed(2))));
    number.value = current;
    paintRange(current);
    change(current);
  });
  number.addEventListener('input', () => {
    const next = number.valueAsNumber;
    if (!Number.isFinite(next) || next < min || next > max) return;
    current = next;
    range.value = toRange(next);
    paintRange(next);
    change(next);
  });
  function commitNumber() {
    const candidate = number.valueAsNumber;
    // Valid edits already reached the model on input. Focusing a rounded
    // inversion result must not overwrite the full-precision fit on blur.
    if (Number.isFinite(candidate) && candidate >= min && candidate <= max) return;
    const next = Number.isFinite(candidate) ? Math.max(min, Math.min(max, candidate)) : current;
    set(next);
    if (next !== current) change(next);
    current = next;
  }
  number.addEventListener('change', commitNumber);
  number.addEventListener('blur', commitNumber);
  set(current);
  // Only shorten the displayed estimate. Keep the physical value for restoring
  // an invalid edit, and show held measurements at their original precision.
  if (!exact) number.value = Number(current.toFixed(2));
  row.append(title, range, number);
  return row;
}

function download(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function downloadCsv(filename, text) {
  download(new Blob([text], { type: 'text/csv;charset=utf-8' }), filename);
}

// Map the interactive dark theme to inks with contrast on white paper.
const inks = {
  pick: '#ad2671', predicted: '#00786c', history: '#00786c', direct: '#00786c', observed: '#bc5205',
  reflected: '#2252aa', head: '#ba5100', truth: '#7d3bb3', first: '#657788',
  'critical-guide': '#7d3bb3', intercept: '#7d3bb3', 'crossover-guide': '#ba5100',
  'receiver-guide': '#596c7d', 'axis-line': '#566477', 'grid-line': '#bdcad6',
};

function printPlot(source) {
  const copy = source.cloneNode(true);
  const elements = copy.querySelectorAll('*');
  source.querySelectorAll('*').forEach((original, i) => {
    const node = elements[i];
    const style = getComputedStyle(original);
    const series = [...node.classList].find(name => Object.hasOwn(inks, name));
    // Copy presentation properties, never page-relative URLs, CSS variables or interactions.
    for (const name of ['stroke-width', 'stroke-dasharray', 'stroke-linejoin', 'opacity']) {
      node.setAttribute(name, style.getPropertyValue(name));
    }
    if (node.matches('text')) {
      node.setAttribute('font-family', 'Arial, sans-serif');
      node.setAttribute('font-size', Math.max(11, parseFloat(style.fontSize)));
      node.setAttribute('font-weight', style.fontWeight);
      node.setAttribute('fill', '#14283e');
    } else if (node.matches('line, path') && series) {
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke', inks[series]);
    } else if (node.matches('circle.pick')) {
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke', inks.pick);
    } else if (node.matches('circle')) {
      const accent = node.matches('.selected, .source') ? '#122a40' : '#657788';
      const color = node.matches('.observation')
        ? (source.closest('.forward-only') ? inks.predicted : inks.observed)
        : inks[series];
      node.setAttribute('fill', color ?? accent);
      node.setAttribute('stroke', '#fff');
    } else if (node.matches('.upper-layer, .lower-layer')) {
      node.setAttribute('fill', node.matches('.upper-layer') ? '#e1edf9' : '#cceae3');
    }
    for (const attr of ['class', 'tabindex', 'role', 'aria-pressed']) node.removeAttribute(attr);
  });
  return copy;
}

function figure(host, title, key, caption) {
  const chart = host.querySelector('svg.plot-svg');
  const { width, height } = chart.viewBox.baseVal;
  const figureWidth = width + 32;
  const svg = SVG('svg', { 'font-family': 'Arial, sans-serif', fill: '#14283e' });
  svg.append(SVG('title', {}, title), SVG('text', { x: 18, y: 26, 'font-size': 15, 'font-weight': 'bold' }, title));
  let x = 18, y = 49;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = '12px Arial, sans-serif';
  for (const entry of key?.children ?? []) {
    const name = entry.querySelector('i').className;
    const length = measure.measureText(entry.textContent).width + 42;
    if (x + length > figureWidth) {
      x = 18;
      y += 20;
    }
    const color = inks[name];
    if (name === 'observed' || name === 'pick') {
      svg.append(SVG('circle', { cx: x + 9, cy: y - 4, r: 4, fill: name === 'pick' ? 'none' : color,
        stroke: color, 'stroke-width': name === 'pick' ? 2 : 0 }));
    } else {
      svg.append(SVG('line', { x1: x, x2: x + 19, y1: y - 4, y2: y - 4, stroke: color,
        'stroke-width': name === 'first' ? 5 : 2,
        'stroke-dasharray': name.endsWith('guide') || name === 'truth' ? '5 3' : 'none' }));
    }
    svg.append(SVG('text', { x: x + 25, y, 'font-size': 12 }, entry.textContent));
    x += length;
  }
  if (key) y += 20;
  const plot = printPlot(chart);
  plot.setAttribute('x', 16);
  plot.setAttribute('y', y - 9);
  plot.setAttribute('width', width);
  plot.setAttribute('height', height);
  plot.removeAttribute('class');
  svg.append(plot);
  y += height;
  for (const line of caption?.() ?? []) {
    y += 16;
    svg.append(SVG('text', { x: 18, y, 'font-size': 12 }, line));
  }
  const figureHeight = y + 15;
  svg.setAttribute('viewBox', `0 0 ${figureWidth} ${figureHeight}`);
  svg.setAttribute('width', figureWidth);
  svg.setAttribute('height', figureHeight);
  svg.prepend(SVG('rect', { width: '100%', height: '100%', fill: '#fff' }));
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
}

async function rasterize(svg) {
  const image = new Image();
  image.src = URL.createObjectURL(svg);
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = Math.round(canvas.width * image.naturalHeight / image.naturalWidth);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(), 'image/png'));
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export function chartDownloads(host, title, key, caption) {
  const header = document.createElement('div');
  header.className = 'chart-downloads';
  header.setAttribute('role', 'group');
  header.setAttribute('aria-label', 'Download ' + title);
  for (const format of ['PNG', 'SVG']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = format;
    button.title = `Download ${title} as ${format}`;
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const svg = figure(host, title, key, caption);
        download(format === 'SVG' ? svg : await rasterize(svg), `${host.id}.${format.toLowerCase()}`);
      } catch {
        window.alert('Unable to export this chart. Try again or choose SVG.');
      } finally {
        button.disabled = false;
      }
    });
    header.append(button);
  }
  host.parentElement.prepend(header);
  return header;
}
