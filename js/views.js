// js/views.js — declarative, diffable visualizations for lesson steps.
//
// Each view is a plain JSON object: { kind: '...', ...props }. `buildView(view)`
// turns it into a virtual node tree, and `renderStage(stage, vnode)` patches the
// previous DOM in place (attributes and text only), so CSS transitions and
// animations survive when consecutive steps share structure.
//
// Adding a kind: write a `viewX(props)` function returning `h(...)` nodes and
// register it in VIEW_KINDS. Unknown kinds render a neutral placeholder and log
// an error (tests/validate-data.mjs checks every kind up front).

const SVG_NS = 'http://www.w3.org/2000/svg';
const PHASE_LABEL = { idle: 'idle', fetch: 'FETCH', decode: 'DECODE', execute: 'EXECUTE', writeback: 'WRITEBACK', halted: 'HALTED' };
const CPU_PARTS = ['pc', 'ir', 'cu', 'bus', 'regs', 'alu', 'mem'];

/* ------------------------------------------------------------------ */
/* Tiny virtual DOM                                                    */
/* ------------------------------------------------------------------ */

/** Create a virtual node. `props` are DOM attributes; children are nodes or strings. */
export function h(tag, props, ...children) {
  return { tag, props: props || {}, children: flatten(children) };
}

function flatten(list, out = []) {
  for (const item of list) {
    if (item === null || item === undefined || item === false || item === true) continue;
    if (Array.isArray(item)) flatten(item, out);
    else out.push(item);
  }
  return out;
}

function setProps(el, oldProps, newProps) {
  for (const key in newProps) {
    if (key === 'key') continue;
    const value = newProps[key];
    if (value === oldProps[key]) continue;
    if (value === null || value === undefined || value === false) {
      el.removeAttribute(key);
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  for (const key in oldProps) {
    if (key === 'key') continue;
    if (!(key in newProps) || newProps[key] === null || newProps[key] === undefined || newProps[key] === false) {
      el.removeAttribute(key);
    }
  }
}

function createNode(vnode, svg) {
  if (typeof vnode !== 'object') return document.createTextNode(String(vnode));
  const isSvg = svg || vnode.tag === 'svg';
  const el = isSvg ? document.createElementNS(SVG_NS, vnode.tag) : document.createElement(vnode.tag);
  setProps(el, {}, vnode.props || {});
  for (const child of vnode.children) el.appendChild(createNode(child, isSvg));
  return el;
}

function patchNode(dom, oldVnode, newVnode, svg) {
  const oldIsText = typeof oldVnode === 'string' || typeof oldVnode === 'number';
  const newIsText = typeof newVnode === 'string' || typeof newVnode === 'number';

  if (newIsText) {
    const text = String(newVnode);
    if (dom && dom.nodeType === 3) {
      if (dom.nodeValue !== text) dom.nodeValue = text;
      return dom;
    }
    const fresh = document.createTextNode(text);
    if (dom) dom.replaceWith(fresh);
    return fresh;
  }

  const isSvg = svg || newVnode.tag === 'svg';
  const sameElement = !oldIsText && oldVnode && typeof oldVnode === 'object' && oldVnode.tag === newVnode.tag && dom && dom.nodeType === 1;

  if (!sameElement) {
    const fresh = createNode(newVnode, svg);
    if (dom) dom.replaceWith(fresh);
    return fresh;
  }

  setProps(dom, oldVnode.props || {}, newVnode.props || {});
  const oldChildren = oldIsText ? [] : oldVnode.children;
  const newChildren = newVnode.children;

  for (let i = 0; i < newChildren.length; i++) {
    const existing = i < oldChildren.length ? dom.childNodes[i] : null;
    const patched = patchNode(existing, i < oldChildren.length ? oldChildren[i] : null, newChildren[i], isSvg);
    if (!existing) dom.appendChild(patched);
  }
  for (let i = dom.childNodes.length - 1; i >= newChildren.length; i--) {
    dom.removeChild(dom.childNodes[i]);
  }
  return dom;
}

/** Create a persistent stage bound to a container element. */
export function createStage(el) {
  return { el, vnode: null, dom: null };
}

/** Patch the stage to show `vnode`. Safe to call on every step. */
export function renderStage(stage, vnode) {
  const previous = stage.dom;
  const next = patchNode(previous, stage.vnode, vnode, false);
  if (!previous) stage.el.replaceChildren(next);
  stage.dom = next;
  stage.vnode = vnode;
}

/** Empty a stage (used when leaving a lesson). */
export function clearStage(stage) {
  stage.el.replaceChildren();
  stage.dom = null;
  stage.vnode = null;
}

/** Views that contain focusable controls or links, so the stage must not be role="img". */
export function isInteractiveView(view) {
  if (!view || typeof view !== 'object') return false;
  if (view.kind === 'bits' && view.editable) return true;
  if (view.kind === 'flow') return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Small shared helpers                                                */
/* ------------------------------------------------------------------ */

function svgRoot(viewBox, className, ...children) {
  return h('svg', {
    viewBox,
    class: 'svg ' + (className || ''),
    role: 'presentation',
    'aria-hidden': 'true',
    preserveAspectRatio: 'xMidYMid meet',
  }, ...children);
}

function chip(label, value, tone) {
  return h('span', { class: 'chip' + (tone ? ' chip-' + tone : '') },
    h('span', { class: 'chip-k' }, label),
    h('span', { class: 'chip-v' }, value));
}

function viewShell(kind, note, ...children) {
  return h('div', { class: 'view view-' + kind, 'data-view': kind },
    ...children,
    note ? h('p', { class: 'view-note' }, note) : null);
}

/* ------------------------------------------------------------------ */
/* bits — toggleable bit cells with live decimal / hex chips           */
/* ------------------------------------------------------------------ */

function bitsValue(bits) {
  const clean = String(bits).replace(/[^01]/g, '');
  return { clean, value: clean ? parseInt(clean, 2) : 0 };
}

function viewBits(view) {
  const { clean, value } = bitsValue(view.bits ?? '0000');
  const width = clean.length || 1;
  const editable = Boolean(view.editable);
  const highlight = Array.isArray(view.highlight) ? view.highlight : [];
  const labels = Array.isArray(view.labels) ? view.labels : null;
  const digits = Math.max(1, Math.ceil(width / 4));
  const hex = '0x' + value.toString(16).toUpperCase().padStart(digits, '0');
  const signed = view.signed ? value - (value >= 2 ** (width - 1) ? 2 ** width : 0) : null;

  const cells = clean.split('').map((bit, i) => {
    const place = labels ? labels[i] : String(2 ** (width - 1 - i));
    const on = bit === '1';
    const common = {
      class: 'bit' + (on ? ' on' : '') + (highlight.includes(i) ? ' hl' : ''),
      'data-bit': editable ? i : null,
    };
    const inner = [
      h('span', { class: 'bit-val' }, bit),
      view.place !== false && labels !== false && place !== undefined && place !== null
        ? h('span', { class: 'bit-place' }, place)
        : null,
    ];
    if (editable) {
      return h('button', {
        ...common,
        type: 'button',
        'aria-pressed': on ? 'true' : 'false',
        'aria-label': `Bit ${width - i} (place value ${2 ** (width - 1 - i)}): ${bit}. Activate to toggle.`,
      }, ...inner);
    }
    return h('span', common, ...inner);
  });

  return viewShell('bits', view.note,
    h('div', { class: 'bits', style: `--bit-cols:${Math.min(width, 8)}` }, ...cells),
    view.wrap ? h('div', { class: 'bits-wrap' }, view.wrap) : null,
    h('div', { class: 'chip-row', 'aria-live': editable ? 'polite' : null },
      chip('DEC', String(value)),
      chip('HEX', hex),
      signed !== null ? chip('SIGNED', String(signed), 'accent') : null,
      chip('BITS', String(width))),
    view.hint || editable
      ? h('p', { class: 'bits-hint' }, view.hint || 'Activate a bit to flip it. The chips update as you go.')
      : null);
}

/* ------------------------------------------------------------------ */
/* circuit — gates, wires and carry chains                             */
/* ------------------------------------------------------------------ */

function cWire(d, on) {
  return h('path', { d, class: 'c-wire' + (on ? ' on' : '') });
}

function cGate(x, y, w, hgt, label, on) {
  return h('g', { class: 'c-gate' + (on ? ' on' : '') },
    h('rect', { x, y, width: w, height: hgt, rx: 9, class: 'c-gate-box' }),
    h('text', { x: x + w / 2, y: y + hgt / 2 + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'c-gate-text' }, label));
}

function cTagText(x, y, text, on) {
  const width = text.length * 7.9 + 18;
  return h('g', { class: 'c-tag' + (on ? ' on' : '') },
    h('rect', { x: x - width / 2, y: y - 13, width, height: 26, rx: 13, class: 'c-tag-box', 'data-w': width.toFixed(1) }),
    h('text', { x, y: y + 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'c-tag-text' }, text));
}

function tagHalf(text) {
  return (text.length * 7.9 + 18) / 2;
}

function circuitLegend(lines) {
  return h('div', { class: 'chip-row circuit-legend' }, ...lines.map((line) => h('span', { class: 'chip' }, line)));
}

function viewCircuitSwitch(view) {
  const on = Boolean(view.on);
  return viewShell('circuit', view.note,
    svgRoot('0 0 480 250', 'circuit-switch',
      h('line', { x1: 60, y1: 150, x2: 150, y2: 150, class: 'c-lead' + (on ? ' on' : '') }),
      h('line', { x1: 330, y1: 150, x2: 420, y2: 150, class: 'c-lead' + (on ? ' on' : '') }),
      h('path', { d: 'M150 150 H330', class: 'c-channel' + (on ? ' on' : '') }),
      h('line', { x1: 205, y1: 112, x2: 275, y2: 112, class: 'c-plate' + (on ? ' on' : '') }),
      h('line', { x1: 240, y1: 112, x2: 240, y2: 58, class: 'c-lead' + (on ? ' on' : '') }),
      h('circle', { cx: 60, cy: 150, r: 5, class: 'c-node' }),
      h('circle', { cx: 420, cy: 150, r: 5, class: 'c-node' + (on ? ' on' : '') }),
      on ? h('circle', { cx: 420, cy: 150, r: 12, class: 'c-glow' }) : null,
      h('text', { x: 60, y: 182, 'text-anchor': 'middle', class: 'c-small' }, 'source'),
      h('text', { x: 420, y: 182, 'text-anchor': 'middle', class: 'c-small' }, 'drain'),
      h('text', { x: 240, y: 176, 'text-anchor': 'middle', class: 'c-small' }, 'channel'),
      cTagText(240, 38, `gate ${on ? 1 : 0}`, on),
      h('text', { x: 240, y: 228, 'text-anchor': 'middle', class: 'c-caption' }, on ? 'gate high → channel conducts → current flows' : 'gate low → channel open → no current'),
    ),
    circuitLegend([on ? 'gate = 1 · switch CLOSED · drain sees the source' : 'gate = 0 · switch OPEN · drain is cut off']));
}

function viewCircuitGates(view) {
  const a = view.a ? 1 : 0;
  const b = view.b ? 1 : 0;
  const out = { and: a & b, or: a | b, not: 1 - a };
  const panel = (x0, title, inputs, result) => {
    const yA = 54;
    const yB = 82;
    const yMid = 68;
    const nodes = [];
    if (title === 'NOT') {
      const tag = 'A ' + a;
      const boxX = x0 + 58;
      nodes.push(cTagText(x0 + 24, yMid, tag, a));
      nodes.push(cWire(`M${x0 + 24 + tagHalf(tag)} ${yMid} H${boxX}`, a));
      nodes.push(cGate(boxX, 46, 54, 44, 'NOT', result));
      nodes.push(cWire(`M${boxX + 54} ${yMid} H${x0 + 130}`, result));
      nodes.push(cTagText(x0 + 158, yMid, 'OUT ' + result, result));
    } else {
      const ta = 'A ' + a;
      const tb = 'B ' + b;
      const boxX = x0 + 66;
      nodes.push(cTagText(x0 + 24, yA, ta, a));
      nodes.push(cTagText(x0 + 24, yB, tb, b));
      nodes.push(cWire(`M${x0 + 24 + tagHalf(ta)} ${yA} H${boxX}`, a));
      nodes.push(cWire(`M${x0 + 24 + tagHalf(tb)} ${yB} H${boxX}`, b));
      nodes.push(cGate(boxX, 46, 56, 44, title, result));
      nodes.push(cWire(`M${boxX + 56} ${yMid} H${x0 + 130}`, result));
      nodes.push(cTagText(x0 + 158, yMid, 'OUT ' + result, result));
    }
    return h('g', null, ...nodes);
  };
  return viewShell('circuit', view.note,
    svgRoot('0 0 560 160', 'circuit-gates',
      panel(8, 'AND', [a, b], out.and),
      panel(192, 'OR', [a, b], out.or),
      panel(376, 'NOT', [a], out.not),
    ),
    circuitLegend([`A = ${a}`, `B = ${b}`, `AND = ${out.and} (1 only when both are 1)`, `OR = ${out.or} (1 when either is 1)`, `NOT A = ${out.not} (flips it)`]));
}

function viewCircuitXor(view) {
  const a = view.a ? 1 : 0;
  const b = view.b ? 1 : 0;
  const x = a ^ b;
  const ta = 'A ' + a;
  const tb = 'B ' + b;
  const yA = 58;
  const yB = 104;
  return viewShell('circuit', view.note,
    svgRoot('0 0 480 170', 'circuit-xor',
      cTagText(58, yA, ta, a),
      cTagText(58, yB, tb, b),
      cWire(`M${58 + tagHalf(ta)} ${yA} H182 V${yA + 6} H186`, a),
      cWire(`M${58 + tagHalf(tb)} ${yB} H182 V${yB - 6} H186`, b),
      cGate(186, 46, 88, 70, 'XOR', x),
      cWire(`M274 81 H382`, x),
      cTagText(410, 81, 'OUT ' + x, x),
      h('text', { x: 230, y: 152, 'text-anchor': 'middle', class: 'c-caption' }, 'OUT = 1 when the inputs differ'),
    ),
    circuitLegend([`A = ${a}`, `B = ${b}`, `XOR = ${x}`, a === b ? 'same inputs → 0' : 'different inputs → 1']));
}

function viewCircuitHalf(view) {
  const a = view.a ? 1 : 0;
  const b = view.b ? 1 : 0;
  const sum = a ^ b;
  const carry = a & b;
  const ta = 'A ' + a;
  const tb = 'B ' + b;
  const yA = 58;
  const yB = 84;
  return viewShell('circuit', view.note,
    svgRoot('0 0 480 252', 'circuit-half',
      cTagText(52, yA, ta, a),
      cTagText(52, yB, tb, b),
      cWire(`M${52 + tagHalf(ta)} ${yA} H170`, a),
      cWire(`M${52 + tagHalf(tb)} ${yB} H170`, b),
      cWire(`M104 ${yA} V170 H170`, a),
      cWire(`M126 ${yB} V196 H170`, b),
      cGate(170, 44, 80, 54, 'XOR', sum),
      cGate(170, 160, 80, 54, 'AND', carry),
      cWire('M250 71 H368', sum),
      cWire('M250 187 H368', carry),
      cTagText(400, 71, 'SUM ' + sum, sum),
      cTagText(402, 187, 'CARRY ' + carry, carry),
      h('text', { x: 300, y: 232, 'text-anchor': 'middle', class: 'c-caption' }, `${a} + ${b} = ${carry}${sum} in binary`),
    ),
    circuitLegend([`A = ${a}`, `B = ${b}`, `SUM = A XOR B = ${sum}`, `CARRY = A AND B = ${carry}`]));
}

function viewCircuitFull(view) {
  const a = view.a ? 1 : 0;
  const b = view.b ? 1 : 0;
  const cin = view.cin ? 1 : 0;
  const x1 = a ^ b;
  const sum = x1 ^ cin;
  const c1 = a & b;
  const c2 = x1 & cin;
  const cout = c1 | c2;
  const ta = 'A ' + a;
  const tb = 'B ' + b;
  const tc = 'Cin ' + cin;
  const yA = 56;
  const yB = 84;
  const yC = 260;
  return viewShell('circuit', view.note,
    svgRoot('0 0 516 300', 'circuit-full',
      cTagText(52, yA, ta, a),
      cTagText(52, yB, tb, b),
      cTagText(54, yC, tc, cin),
      // inputs
      cWire(`M${52 + tagHalf(ta)} ${yA} H132`, a),
      cWire(`M${52 + tagHalf(tb)} ${yB} H132`, b),
      cWire(`M${54 + tagHalf(tc)} ${yC} H258`, cin),
      // branches down to AND1
      cWire(`M112 ${yA} V172 H132`, a),
      cWire(`M124 ${yB} V198 H132`, b),
      // XOR1 → XOR2 and AND2
      cWire('M200 68 H240 V110 H258', x1),
      cWire('M246 110 V236 H258', x1),
      // Cin branch up to XOR2
      cWire('M216 260 V134 H258', cin),
      // gates
      cGate(132, 44, 68, 52, 'XOR', x1),
      cGate(132, 160, 68, 52, 'AND', c1),
      cGate(258, 96, 72, 52, 'XOR', sum),
      cGate(258, 222, 72, 52, 'AND', c2),
      cGate(372, 170, 64, 52, 'OR', cout),
      // outputs
      cWire('M330 122 H451', sum),
      cWire('M200 186 H352 V184 H372', c1),
      cWire('M330 248 H352 V208 H372', c2),
      cWire('M436 196 H443', cout),
      cTagText(478, 122, 'SUM ' + sum, sum),
      cTagText(478, 196, 'CARRY ' + cout, cout),
      h('text', { x: 258, y: 292, 'text-anchor': 'middle', class: 'c-caption' }, `${a} + ${b} + ${cin} = ${cout}${sum} in binary`),
    ),
    circuitLegend([
      `A = ${a}`, `B = ${b}`, `Cin = ${cin}`,
      `XOR1 = ${x1}`, `SUM = ${sum}`, `CARRY = ${cout}`,
    ]));
}

function viewCircuitChain(view) {
  const hot = Array.isArray(view.hot) ? view.hot : [];
  const boxes = [0, 1, 2, '…', 62, 63];
  const width = 76;
  const gap = 14;
  const x0 = 14;
  const nodes = [];
  boxes.forEach((bit, i) => {
    const x = x0 + i * (width + gap);
    const numeric = typeof bit === 'number';
    const on = numeric && hot.includes(bit);
    if (i > 0) {
      const prev = boxes[i - 1];
      const wireOn = typeof prev === 'number' && hot.includes(prev);
      nodes.push(cWire(`M${x - gap} 64 H${x}`, wireOn));
      nodes.push(h('path', { d: `M${x - 5} 58 L${x} 64 L${x - 5} 70`, class: 'c-arrow' + (wireOn ? ' on' : '') }));
    }
    nodes.push(h('g', { class: 'c-fa' + (on ? ' on' : '') },
      h('rect', { x, y: 32, width, height: 64, rx: 9, class: 'c-gate-box' }),
      h('text', { x: x + width / 2, y: 56, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'c-gate-text' }, numeric ? 'FA' : '…'),
      h('text', { x: x + width / 2, y: 78, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'c-fa-sub' }, numeric ? `bit ${bit}` : ''),
    ));
  });
  nodes.push(h('text', { x: 260, y: 20, 'text-anchor': 'middle', class: 'c-caption' }, 'carry ripples from bit 0 toward bit 63 →'));
  nodes.push(h('text', { x: 260, y: 122, 'text-anchor': 'middle', class: 'c-caption' }, 'each FA waits for the carry from the one on its right'));
  const carryText = !hot.length
    ? 'no bit yet'
    : hot.length > 6
      ? `bit 0 … bit ${Math.max(...hot.filter((n) => typeof n === 'number'))} (${hot.length} of 64 stages)`
      : hot.map((n) => 'bit ' + n).join(', ');
  return viewShell('circuit', view.note, svgRoot('0 0 560 136', 'circuit-chain', ...nodes),
    circuitLegend([`carry has arrived at: ${carryText}`]));
}

function viewCircuit(view) {
  switch (view.variant) {
    case 'switch': return viewCircuitSwitch(view);
    case 'gates': return viewCircuitGates(view);
    case 'xor': return viewCircuitXor(view);
    case 'half': return viewCircuitHalf(view);
    case 'full': return viewCircuitFull(view);
    case 'chain': return viewCircuitChain(view);
    default:
      console.error('[views] unknown circuit variant:', view.variant);
      return viewShell('circuit', null);
  }
}

/* ------------------------------------------------------------------ */
/* cpu — floor plan with a highlighted part                            */
/* ------------------------------------------------------------------ */

function viewCpu(view) {
  const active = Array.isArray(view.active) ? view.active : [];
  const phase = view.phase && PHASE_LABEL[view.phase] ? view.phase : null;
  const regs = Array.isArray(view.regs) ? view.regs : null;
  const box = (part, name, ...children) => h('div', {
    class: 'cpu-box cpu-' + part + (active.includes(part) ? ' on' : ''),
    'data-part': part,
  }, h('span', { class: 'cpu-name' }, name), ...children);

  const regChips = regs
    ? regs.map((value, i) => h('span', { class: 'cpu-reg', 'data-reg': 'R' + i, 'data-val': String(value) },
      h('span', { class: 'cpu-reg-k' }, 'R' + i), h('span', { class: 'cpu-reg-v' }, String(value))))
    : [h('span', { class: 'cpu-desc' }, 'R0 R1 R2 R3')];
  if (view.z !== undefined && view.z !== null) {
    regChips.push(h('span', { class: 'cpu-reg cpu-z' + (view.z ? ' on' : '') },
      h('span', { class: 'cpu-reg-k' }, 'Z'), h('span', { class: 'cpu-reg-v' }, view.z ? '1' : '0')));
  }

  return viewShell('cpu', view.note,
    h('div', { class: 'cpu' + (phase ? ' has-phase' : ''), 'data-phase': phase || 'idle' },
      phase ? h('div', { class: 'cpu-phase' },
        h('span', { class: 'v-label' }, 'Phase'),
        h('b', { class: 'cpu-phase-name' }, PHASE_LABEL[phase]),
        view.phaseNote ? h('span', { class: 'cpu-phase-note' }, view.phaseNote) : null) : null,
      h('div', { class: 'cpu-grid' },
        box('pc', 'PC · program counter', h('b', { class: 'cpu-val' }, view.pc !== undefined && view.pc !== null ? String(view.pc) : '—')),
        box('ir', 'IR · instruction register', h('b', { class: 'cpu-val cpu-ir' }, view.ir || '—')),
        box('cu', 'Control unit', h('span', { class: 'cpu-desc' }, view.cuText || 'decode opcode · select units · write enable')),
        box('bus', 'Bus', h('span', { class: 'cpu-desc' }, view.busText || 'address · data · control')),
        box('regs', 'Register file', ...regChips),
        box('alu', 'ALU', h('b', { class: 'cpu-val' }, view.alu || 'add · subtract · multiply'),
          h('span', { class: 'cpu-sub' }, view.aluSub || 'result + zero flag')),
        box('mem', 'Memory', h('b', { class: 'cpu-val' }, view.mem || 'RAM off-chip'),
          h('span', { class: 'cpu-sub' }, view.memSub || 'reached through the bus')),
      ),
    ));
}

/* ------------------------------------------------------------------ */
/* code — mono listing with an active line                             */
/* ------------------------------------------------------------------ */

function viewCode(view) {
  const lines = Array.isArray(view.lines) ? view.lines : [];
  const active = Number.isInteger(view.active) ? view.active : -1;
  const numbers = Array.isArray(view.numbers) ? view.numbers : null;
  return viewShell('code', view.note,
    h('div', { class: 'code' + (view.wrap ? ' code-wrap' : '') },
      view.label ? h('div', { class: 'code-head' }, h('span', { class: 'v-label' }, view.label)) : null,
      h('div', { class: 'code-body', role: 'presentation' },
        ...lines.map((line, i) => h('div', { class: 'code-line' + (i === active ? ' on' : '') + (line === '' ? ' code-blank' : '') },
          numbers ? h('span', { class: 'code-n' }, numbers[i] ?? '') : null,
          h('span', { class: 'code-t' }, line === '' ? '\u00a0' : line),
          i === active ? h('span', { class: 'code-caret', 'aria-hidden': 'true' }, '◂') : null)))));
}

/* ------------------------------------------------------------------ */
/* cells — numbered registers / memory cells                           */
/* ------------------------------------------------------------------ */

function viewCells(view) {
  const rows = Array.isArray(view.rows) ? view.rows : [];
  return viewShell('cells', view.note,
    h('div', { class: 'cells' },
      ...rows.map((row) => h('div', { class: 'cells-row' },
        row.label ? h('div', { class: 'cells-label' }, h('span', { class: 'v-label' }, row.label)) : null,
        h('div', { class: 'cells-list' },
          ...(row.cells || []).map((cell) => h('div', { class: 'cell' + (cell.state ? ' ' + cell.state : '') },
            cell.label !== undefined && cell.label !== null ? h('span', { class: 'cell-k' }, String(cell.label)) : null,
            h('span', { class: 'cell-v' }, String(cell.value ?? ''))))),
        row.note ? h('div', { class: 'cells-note' }, row.note) : null))));
}

/* ------------------------------------------------------------------ */
/* ladder — log-scale latency bars                                     */
/* ------------------------------------------------------------------ */

const LADDER_LOG_MIN = Math.log10(0.1); // 0.1 ns
const LADDER_LOG_MAX = Math.log10(1e9); // 1 s

export function ladderPct(value) {
  const v = Number(value);
  if (!Number.isFinite(v) || v <= 0) return 0;
  const clamped = Math.min(Math.max(v, 0.1), 1e9);
  return ((Math.log10(clamped) - LADDER_LOG_MIN) / (LADDER_LOG_MAX - LADDER_LOG_MIN)) * 100;
}

function viewLadder(view) {
  const rows = Array.isArray(view.rows) ? view.rows : [];
  const highlight = Array.isArray(view.highlight) ? view.highlight : view.highlight ? [view.highlight] : [];
  return viewShell('ladder', view.note,
    h('div', { class: 'ladder' },
      ...rows.map((row) => {
        const pct = ladderPct(row.value);
        const on = highlight.includes(row.name);
        return h('div', { class: 'ladder-row' + (on ? ' on' : '') },
          h('div', { class: 'ladder-head' },
            h('span', { class: 'ladder-name' }, row.name),
            h('span', { class: 'ladder-val' }, row.display)),
          h('div', { class: 'ladder-track' },
            h('div', { class: 'ladder-bar', style: `width:${pct.toFixed(1)}%` })),
          row.detail || row.human
            ? h('div', { class: 'ladder-meta' },
              row.detail ? h('span', { class: 'ladder-detail' }, row.detail) : null,
              row.human ? h('span', { class: 'ladder-human' }, row.human) : null)
            : null);
      })),
    h('p', { class: 'ladder-axis' }, view.axis || 'Log scale: each equal step is 10× longer. Values are illustrative, for a typical laptop.'));
}

/* ------------------------------------------------------------------ */
/* timeline — lanes with bars and markers                              */
/* ------------------------------------------------------------------ */

function viewTimeline(view) {
  const lanes = Array.isArray(view.lanes) ? view.lanes : [];
  let maxEnd = Number(view.total) || 0;
  for (const lane of lanes) for (const bar of lane.bars || []) maxEnd = Math.max(maxEnd, Number(bar.end) || 0);
  const total = maxEnd > 0 ? maxEnd : 1;
  const markers = Array.isArray(view.markers) ? view.markers : [];
  const pct = (v) => (Math.max(0, Math.min(total, Number(v) || 0)) / total) * 100;

  return viewShell('timeline', view.note,
    h('div', { class: 'tl-scroll' },
      h('div', { class: 'timeline' },
        markers.length
          ? h('div', { class: 'tl-marks' },
            h('span', { class: 'tl-lane-name' }),
            h('div', { class: 'tl-mark-row' },
              ...markers.map((m) => h('span', { class: 'tl-mark', style: `left:${pct(m.at).toFixed(2)}%` }, m.label || ''))))
          : null,
        ...lanes.map((lane) => h('div', { class: 'tl-lane' },
          h('span', { class: 'tl-lane-name' }, lane.name),
          h('div', { class: 'tl-track' },
            ...markers.map((m) => h('span', { class: 'tl-mark-line', style: `left:${pct(m.at).toFixed(2)}%` })),
            ...(lane.bars || []).map((bar) => {
              const left = pct(bar.start);
              const width = Math.max(0.6, pct(bar.end) - left);
              return h('span', {
                class: 'tl-bar tone-' + (bar.tone || 'a') + (bar.label && width < 11 ? ' tl-bar-narrow' : ''),
                style: `left:${left.toFixed(2)}%;width:${width.toFixed(2)}%`,
                title: bar.title || null,
              }, bar.label || '');
            })))))),
    view.axis ? h('p', { class: 'tl-axis' }, view.axis) : null,
    view.legend
      ? h('div', { class: 'chip-row tl-legend' }, ...view.legend.map((item) => h('span', { class: 'chip' }, item)))
      : null);
}

/* ------------------------------------------------------------------ */
/* tree — directory / inode rows with indentation and states           */
/* ------------------------------------------------------------------ */

const TREE_KIND_LABEL = { dir: 'DIR', file: 'FILE', entry: 'NAME', inode: 'INODE', block: 'BLK', note: 'NOTE' };

function viewTree(view) {
  const nodes = Array.isArray(view.nodes) ? view.nodes : [];
  return viewShell('tree', view.note,
    h('div', { class: 'tree' },
      ...nodes.map((node) => {
        const depth = Math.max(0, Number(node.depth) || 0);
        const kind = node.kind || 'note';
        const state = node.state ? ' state-' + node.state : '';
        return h('div', { class: 'tree-row' + state, style: `--depth:${depth}` },
          h('span', { class: 'tree-kind tree-kind-' + kind }, TREE_KIND_LABEL[kind] || kind.toUpperCase()),
          h('span', { class: 'tree-label' }, node.label),
          node.meta ? h('span', { class: 'tree-meta' }, node.meta) : null);
      })));
}

/* ------------------------------------------------------------------ */
/* disk — platter sectors or NAND blocks / pages                       */
/* ------------------------------------------------------------------ */

function annularWedge(cx, cy, rOuter, rInner, a0, a1) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const p = (r, a) => [cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a))];
  const [x0, y0] = p(rOuter, a0);
  const [x1, y1] = p(rOuter, a1);
  const [x2, y2] = p(rInner, a1);
  const [x3, y3] = p(rInner, a0);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${rOuter} ${rOuter} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} A${rInner} ${rInner} 0 ${large} 0 ${x3.toFixed(1)} ${y3.toFixed(1)} Z`;
}

function viewDiskPlatter(view) {
  const tracks = Number(view.tracks) || 4;
  const sectors = Number(view.sectors) || 8;
  const cx = 168;
  const cy = 138;
  const outerR = 122;
  const trackW = 23;
  const gap = 2;
  const hot = Array.isArray(view.hot) ? view.hot : [];
  const hotKey = new Map();
  for (const item of hot) hotKey.set(`${item.track}:${item.sector}`, item.state || 'on');
  const rotation = Number(view.rotation) || 0;
  const step = 360 / sectors;
  const nodes = [];

  for (let t = 0; t < tracks; t++) {
    const rOuter = outerR - t * trackW;
    const rInner = rOuter - trackW + gap;
    for (let s = 0; s < sectors; s++) {
      const a0 = -90 + rotation + s * step;
      const a1 = a0 + step;
      const state = hotKey.get(`${t}:${s}`);
      nodes.push(h('path', {
        d: annularWedge(cx, cy, rOuter, rInner, a0, a1),
        class: 'sector' + (state ? ' state-' + state : ''),
      }));
    }
  }
  nodes.push(h('circle', { cx, cy, r: 17, class: 'platter-hub' }));
  nodes.push(h('circle', { cx, cy, r: 5, class: 'platter-spindle' }));

  // Arm: pivots at the lower right, points at the first highlighted sector (or track 0, sector 0).
  const focus = hot[0] || { track: 0, sector: 0 };
  const fTrack = Math.min(Math.max(0, Number(focus.track) || 0), tracks - 1);
  const fSector = Math.min(Math.max(0, Number(focus.sector) || 0), sectors - 1);
  const rHead = outerR - fTrack * trackW - trackW / 2;
  const midAngle = -90 + rotation + fSector * step + step / 2;
  const hx = cx + rHead * Math.cos((midAngle * Math.PI) / 180);
  const hy = cy + rHead * Math.sin((midAngle * Math.PI) / 180);
  const px = 452;
  const py = 250;
  nodes.push(h('line', { x1: px, y1: py, x2: hx, y2: hy, class: 'platter-arm' }));
  nodes.push(h('circle', { cx: hx, cy: hy, r: 5.5, class: 'platter-head' }));
  nodes.push(h('circle', { cx: px, cy: py, r: 8, class: 'platter-pivot' }));
  nodes.push(h('text', { x: px, y: 270, 'text-anchor': 'middle', class: 'c-small' }, 'arm'));

  // Track brackets on the left.
  for (let t = 0; t < tracks; t++) {
    const rMid = outerR - t * trackW - trackW / 2;
    const y = cy - rMid;
    nodes.push(h('line', { x1: 16, y1: y, x2: cx - rMid, y2: y, class: 'platter-tick' }));
    nodes.push(h('text', { x: 12, y: y + 0.5, 'text-anchor': 'end', 'dominant-baseline': 'central', class: 'c-fa-sub' }, `t${t}`));
  }

  return viewShell('disk', view.note,
    svgRoot('0 0 480 284', 'disk-platter', ...nodes),
    view.legend ? h('div', { class: 'chip-row' }, ...view.legend.map((item) => h('span', { class: 'chip' }, item))) : null);
}

const NAND_STATE_LABEL = {
  valid: 'holds data',
  stale: 'stale · erase later',
  erased: 'erased · ready',
  write: 'writing now',
  free: 'empty',
  bad: 'bad block',
};

function viewDiskNand(view) {
  const blocks = Array.isArray(view.blocks) ? view.blocks : [];
  return viewShell('disk', view.note,
    h('div', { class: 'nand' },
      ...blocks.map((block) => h('div', { class: 'nand-block' },
        h('div', { class: 'nand-head' },
          h('span', { class: 'v-label' }, block.label || 'Block'),
          block.sub ? h('span', { class: 'nand-sub' }, block.sub) : null),
        h('div', { class: 'nand-pages' },
          ...(block.pages || []).map((page) => h('div', { class: 'nand-page state-' + (page.state || 'valid') },
            h('span', { class: 'nand-p' }, page.label || ''),
            h('span', { class: 'nand-state' }, page.text || NAND_STATE_LABEL[page.state] || page.state || '')))))),
    ),
    view.legend ? h('div', { class: 'chip-row nand-legend' }, ...view.legend.map((item) => h('span', { class: 'chip' }, item))) : null);
}

function viewDisk(view) {
  if (view.variant === 'nand') return viewDiskNand(view);
  return viewDiskPlatter(view);
}

/* ------------------------------------------------------------------ */
/* flow — a numbered journey with links back to lessons               */
/* ------------------------------------------------------------------ */

function viewFlow(view) {
  const steps = Array.isArray(view.steps) ? view.steps : [];
  const active = Number.isInteger(view.active) ? view.active : 0;
  return viewShell('flow', view.note,
    h('ol', { class: 'flow' },
      ...steps.map((step, i) => {
        const state = i < active ? 'done' : i === active ? 'now' : 'todo';
        return h('li', { class: 'flow-step ' + state, 'aria-current': i === active ? 'step' : null },
          h('span', { class: 'flow-n' }, i < active ? '✓' : String(step.n ?? i + 1)),
          h('div', { class: 'flow-main' },
            h('div', { class: 'flow-top' },
              h('span', { class: 'flow-label' }, step.label),
              step.lesson
                ? h('a', { class: 'flow-link', href: `#/lesson/${step.lesson}/1`, title: `Revisit the lesson: ${step.lessonTitle || step.lesson}` }, step.tag || 'lesson')
                : null),
            i === active && step.detail ? h('p', { class: 'flow-detail' }, step.detail) : null));
      })));
}

/* ------------------------------------------------------------------ */
/* costchips — a grid of labelled numbers                              */
/* ------------------------------------------------------------------ */

function viewCostChips(view) {
  const items = Array.isArray(view.items) ? view.items : [];
  return viewShell('costchips', view.note,
    h('div', { class: 'cost-grid' },
      ...items.map((item) => h('div', { class: 'cost-item tone-' + (item.tone || 'plain') },
        h('span', { class: 'cost-k' }, item.label),
        h('span', { class: 'cost-v' }, item.value)))));
}

/* ------------------------------------------------------------------ */
/* annotation — label + text cards                                     */
/* ------------------------------------------------------------------ */

function viewAnnotation(view) {
  const items = Array.isArray(view.items) ? view.items : [];
  return viewShell('annotation', view.note,
    h('div', { class: 'anno-grid' },
      ...items.map((item) => h('div', { class: 'anno tone-' + (item.tone || 'accent') },
        h('span', { class: 'anno-k' }, item.label),
        h('p', { class: 'anno-t' }, item.text)))));
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

export const VIEW_KINDS = Object.freeze({
  bits: viewBits,
  circuit: viewCircuit,
  cpu: viewCpu,
  code: viewCode,
  cells: viewCells,
  ladder: viewLadder,
  timeline: viewTimeline,
  tree: viewTree,
  disk: viewDisk,
  flow: viewFlow,
  costchips: viewCostChips,
  annotation: viewAnnotation,
});

export const VIEW_KIND_LIST = Object.freeze(Object.keys(VIEW_KINDS));

/** Build a virtual node for a view object. Unknown kinds render a placeholder + console error. */
export function buildView(view) {
  if (!view || typeof view !== 'object' || typeof view.kind !== 'string') {
    console.error('[views] view is missing a kind');
    return h('div', { class: 'view view-unknown' }, 'Visualization unavailable.');
  }
  const build = VIEW_KINDS[view.kind];
  if (!build) {
    console.error(`[views] unknown view kind: ${view.kind}`);
    return h('div', { class: 'view view-unknown' }, 'Visualization unavailable.');
  }
  return build(view);
}

export { CPU_PARTS };
