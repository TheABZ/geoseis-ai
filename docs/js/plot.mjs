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
  for (let exponent = lo; exponent <= hi; exponent += 1) {
    for (const factor of [1, 2, 5]) {
      const value = factor * 10 ** exponent;
      if (value >= min && value <= max) all.push({ value, major: factor === 1 || hi - lo <= 1 });
    }
  }
  return all.filter(tick => tick.major).length < 3 && all.length <= count + 2
    ? all.map(tick => ({ ...tick, major: true })) : all;
}

export function axes({ width = 880, height = 350, xDomain, yDomain, xLabel, yLabel, log = false, depthDown = false, label }) {
  const svg = svgView(width, height, label);
  const left = 72, right = width - 26, top = 20, bottom = height - 56;
  const transform = log ? Math.log10 : value => value;
  const scale = ([min, max], from, to) => value =>
    from + (to - from) * (transform(value) - transform(min)) / (transform(max) - transform(min));
  const x = scale(xDomain, left, right);
  const y = scale(yDomain, depthDown ? top : bottom, depthDown ? bottom : top);
  function addTicks(domain, count, orientation, measure) {
    const ticks = log ? logTicks(domain, count) : linearTicks(domain, count);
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
        }, format(value)));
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

export function rangeControl(label, bounds, value, change, { logarithmic = false, precision = 1 } = {}) {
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
  let current = Number(value.toFixed(2));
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
  row.append(title, range, number);
  return row;
}
