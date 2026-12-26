#!/usr/bin/env node
// tests/validate-data.mjs — content schema, view shapes, search index and the
// pure CPU model (js/cpu.js) used by the playground.
//
// Usage: node tests/validate-data.mjs            (all checks, exit 0 only if every one passes)
//        node tests/validate-data.mjs --quiet    (summary only)

import { LESSONS, MODULES, getLesson, lessonPosition, buildSearchIndex, searchIndex } from '../js/lessons.js';
import { VIEW_KIND_LIST, isInteractiveView, CPU_PARTS } from '../js/views.js';
import * as cpu from '../js/cpu.js';
import { DRILL_QUESTIONS } from '../js/drill.js';

const QUIET = process.argv.includes('--quiet');
const failures = [];
let passed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed += 1;
    if (!QUIET) console.log(`PASS  ${name}`);
  } else {
    failures.push({ name, detail });
    console.log(`FAIL  ${name}`);
    if (detail !== undefined) {
      const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
      console.log(`        ${String(text).slice(0, 900)}`);
    }
  }
  return !!cond;
}

function section(title) {
  if (!QUIET) console.log(`\n-- ${title} --`);
}

const words = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isStrArr = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const sameArr = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

// ===========================================================================
// 2. View schema (declared before the course loop so validators exist when it runs)

const CIRCUIT_VARIANTS = {
  switch: { on: 'bool' },
  gates: { a: 'bool', b: 'bool' },
  xor: { a: 'bool', b: 'bool' },
  half: { a: 'bool', b: 'bool' },
  full: { a: 'bool', b: 'bool', cin: 'bool' },
  chain: { hot: 'hot' },
};
const PHASES = ['idle', 'fetch', 'decode', 'execute', 'writeback', 'halted'];
const CELL_STATES = ['on', 'updated', 'warn', 'bad'];
const TREE_KINDS = ['dir', 'file', 'entry', 'inode', 'block', 'note'];
const TREE_STATES = ['on', 'new', 'gone', 'stale', 'warn'];
const NAND_STATES = ['valid', 'stale', 'erased', 'write', 'free', 'bad'];
const SECTOR_STATES = ['on', 'read', 'write', 'dim'];
const TONES = ['accent', 'good', 'warn', 'bad'];

function keysOk(view, allowed, path, errors) {
  for (const k of Object.keys(view)) {
    if (!allowed.includes(k)) errors.push(`${path}: unexpected key "${k}"`);
  }
}

function validateView(view, path, errors, ctx) {
  if (!view || typeof view !== 'object' || Array.isArray(view)) { errors.push(`${path}: view must be an object`); return; }
  if (typeof view.kind !== 'string' || !VIEW_KIND_LIST.includes(view.kind)) {
    errors.push(`${path}: unknown view kind "${view.kind}" (known: ${VIEW_KIND_LIST.join(', ')})`);
    return;
  }
  if (view.note !== undefined && !isStr(view.note)) errors.push(`${path}: note must be a non-empty string`);
  if (view.id !== undefined && !isStr(view.id)) errors.push(`${path}: id must be a non-empty string`);

  switch (view.kind) {
    case 'bits': {
      keysOk(view, ['kind', 'id', 'bits', 'labels', 'place', 'signed', 'editable', 'highlight', 'wrap', 'note', 'hint'], path, errors);
      if (!/^[01]{1,64}$/.test(String(view.bits))) { errors.push(`${path}: bits must be 1–64 binary digits`); return; }
      const width = view.bits.length;
      if (view.labels !== undefined && view.labels !== false) {
        if (!Array.isArray(view.labels) || view.labels.length !== width) errors.push(`${path}: labels must be false or an array of ${width} values`);
      }
      if (view.place !== undefined && typeof view.place !== 'boolean') errors.push(`${path}: place must be boolean`);
      if (view.signed !== undefined) {
        if (typeof view.signed !== 'boolean') errors.push(`${path}: signed must be boolean`);
        else if (view.signed && width < 2) errors.push(`${path}: signed needs at least 2 bits`);
      }
      if (view.editable !== undefined && typeof view.editable !== 'boolean') errors.push(`${path}: editable must be boolean`);
      if (view.highlight !== undefined) {
        if (!Array.isArray(view.highlight) || !view.highlight.every((i) => isInt(i) && i >= 0 && i < width)) errors.push(`${path}: highlight must index bits 0–${width - 1}`);
      }
      if (view.wrap !== undefined && !isStr(view.wrap)) errors.push(`${path}: wrap must be a string`);
      if (view.hint !== undefined && !isStr(view.hint)) errors.push(`${path}: hint must be a string`);
      break;
    }
    case 'circuit': {
      keysOk(view, ['kind', 'id', 'variant', 'on', 'a', 'b', 'cin', 'hot', 'note'], path, errors);
      const spec = CIRCUIT_VARIANTS[view.variant];
      if (!spec) { errors.push(`${path}: unknown circuit variant "${view.variant}"`); return; }
      for (const [key, type] of Object.entries(spec)) {
        const val = view[key];
        if (type === 'bool' && typeof val !== 'boolean') errors.push(`${path}: circuit ${view.variant} needs boolean "${key}"`);
        if (type === 'hot') {
          if (!Array.isArray(val) || val.length === 0 || !val.every((n) => isInt(n) && n >= 0 && n <= 63) || new Set(val).size !== val.length) {
            errors.push(`${path}: circuit chain needs "hot" as distinct bit numbers 0–63`);
          }
        }
      }
      if (view.variant !== 'chain' && view.hot !== undefined) errors.push(`${path}: "hot" only applies to the chain variant`);
      break;
    }
    case 'cpu': {
      keysOk(view, ['kind', 'id', 'active', 'phase', 'phaseNote', 'pc', 'ir', 'regs', 'z', 'cuText', 'busText', 'alu', 'aluSub', 'mem', 'memSub', 'note'], path, errors);
      if (!Array.isArray(view.active) || !view.active.every((a) => CPU_PARTS.includes(a))) errors.push(`${path}: active must be a list of CPU parts (${CPU_PARTS.join(', ')})`);
      if (!PHASES.includes(view.phase)) errors.push(`${path}: phase must be one of ${PHASES.join(', ')}`);
      if (view.pc !== undefined && !(isInt(view.pc) && view.pc >= 0 && view.pc <= 255)) errors.push(`${path}: pc must be an integer 0–255`);
      if (view.regs !== undefined && !(Array.isArray(view.regs) && view.regs.length === 4 && view.regs.every((n) => isInt(n) && n >= 0 && n <= 255))) errors.push(`${path}: regs must be four integers 0–255`);
      if (view.z !== undefined && typeof view.z !== 'boolean') errors.push(`${path}: z must be boolean`);
      for (const key of ['phaseNote', 'ir', 'cuText', 'busText', 'alu', 'aluSub', 'mem', 'memSub']) {
        if (view[key] !== undefined && typeof view[key] !== 'string') errors.push(`${path}: ${key} must be a string`);
      }
      break;
    }
    case 'code': {
      keysOk(view, ['kind', 'id', 'lines', 'numbers', 'active', 'label', 'wrap', 'note'], path, errors);
      if (!isStrArr(view.lines) || view.lines.length === 0) { errors.push(`${path}: lines must be a non-empty array of strings`); return; }
      if (view.lines.some((l) => l.length > 140)) errors.push(`${path}: a code line is longer than 140 characters`);
      if (view.numbers !== undefined && (!Array.isArray(view.numbers) || view.numbers.length !== view.lines.length)) errors.push(`${path}: numbers must match lines in length`);
      if (view.active !== undefined && !(isInt(view.active) && view.active >= -1 && view.active < view.lines.length)) errors.push(`${path}: active must be -1 or a line index`);
      if (view.label !== undefined && !isStr(view.label)) errors.push(`${path}: label must be a string`);
      if (view.wrap !== undefined && typeof view.wrap !== 'boolean') errors.push(`${path}: wrap must be boolean`);
      break;
    }
    case 'cells': {
      keysOk(view, ['kind', 'id', 'rows', 'note'], path, errors);
      if (!Array.isArray(view.rows) || view.rows.length === 0) { errors.push(`${path}: rows must be a non-empty array`); return; }
      view.rows.forEach((row, ri) => {
        const rp = `${path} row ${ri + 1}`;
        if (!row || typeof row !== 'object') { errors.push(`${rp}: must be an object`); return; }
        keysOk(row, ['label', 'cells', 'note'], rp, errors);
        if (!isStr(row.label)) errors.push(`${rp}: label is required`);
        if (row.note !== undefined && !isStr(row.note)) errors.push(`${rp}: note must be a string`);
        if (!Array.isArray(row.cells) || row.cells.length === 0) { errors.push(`${rp}: cells must be a non-empty array`); return; }
        row.cells.forEach((cell, ci) => {
          const cp = `${rp} cell ${ci + 1}`;
          if (!cell || typeof cell !== 'object') { errors.push(`${cp}: must be an object`); return; }
          keysOk(cell, ['label', 'value', 'state'], cp, errors);
          if (!isStr(cell.label)) errors.push(`${cp}: label is required`);
          if (typeof cell.value !== 'string' && !isNum(cell.value)) errors.push(`${cp}: value must be a string or number`);
          if (cell.state !== undefined && !CELL_STATES.includes(cell.state)) errors.push(`${cp}: unknown state "${cell.state}"`);
        });
      });
      break;
    }
    case 'ladder': {
      keysOk(view, ['kind', 'id', 'rows', 'highlight', 'axis', 'note'], path, errors);
      if (!Array.isArray(view.rows) || view.rows.length === 0) { errors.push(`${path}: rows must be a non-empty array`); return; }
      const names = [];
      view.rows.forEach((row, ri) => {
        const rp = `${path} row ${ri + 1}`;
        if (!row || typeof row !== 'object') { errors.push(`${rp}: must be an object`); return; }
        keysOk(row, ['name', 'value', 'display', 'detail', 'human'], rp, errors);
        if (!isStr(row.name)) errors.push(`${rp}: name is required`);
        names.push(row.name);
        if (!(isNum(row.value) && row.value > 0 && row.value <= 1e9)) errors.push(`${rp}: value must be a number of nanoseconds in (0, 1e9]`);
        if (!isStr(row.display)) errors.push(`${rp}: display is required`);
        if (row.detail !== undefined && !isStr(row.detail)) errors.push(`${rp}: detail must be a string`);
        if (row.human !== undefined && !isStr(row.human)) errors.push(`${rp}: human must be a string`);
      });
      if (new Set(names).size !== names.length) errors.push(`${path}: row names must be unique`);
      if (view.highlight !== undefined && !(Array.isArray(view.highlight) && view.highlight.every((n) => names.includes(n)))) errors.push(`${path}: highlight must name rows that exist`);
      if (view.axis !== undefined && !isStr(view.axis)) errors.push(`${path}: axis must be a string`);
      break;
    }
    case 'timeline': {
      keysOk(view, ['kind', 'id', 'lanes', 'markers', 'total', 'axis', 'legend', 'note'], path, errors);
      const total = view.total;
      if (!(isNum(total) && total > 0)) { errors.push(`${path}: total must be a positive number`); return; }
      if (!Array.isArray(view.lanes) || view.lanes.length === 0) { errors.push(`${path}: lanes must be a non-empty array`); return; }
      view.lanes.forEach((lane, li) => {
        const lp = `${path} lane ${li + 1}`;
        if (!lane || typeof lane !== 'object') { errors.push(`${lp}: must be an object`); return; }
        keysOk(lane, ['name', 'bars'], lp, errors);
        if (!isStr(lane.name)) errors.push(`${lp}: name is required`);
        if (!Array.isArray(lane.bars) || lane.bars.length === 0) { errors.push(`${lp}: bars must be a non-empty array`); return; }
        lane.bars.forEach((bar, bi) => {
          const bp = `${lp} bar ${bi + 1}`;
          if (!bar || typeof bar !== 'object') { errors.push(`${bp}: must be an object`); return; }
          keysOk(bar, ['start', 'end', 'tone', 'label', 'title'], bp, errors);
          if (!(isNum(bar.start) && isNum(bar.end) && bar.start >= 0 && bar.end > bar.start && bar.end <= total)) errors.push(`${bp}: needs 0 ≤ start < end ≤ total`);
          if (bar.tone !== undefined && !['a', 'b', 'c', 'd'].includes(bar.tone)) errors.push(`${bp}: tone must be a, b, c or d`);
          if (bar.label !== undefined && typeof bar.label !== 'string') errors.push(`${bp}: label must be a string`);
          if (typeof bar.label === 'string' && bar.label.length > 26) errors.push(`${bp}: label is too long for a bar ("${bar.label}")`);
        });
      });
      if (view.markers !== undefined) {
        if (!Array.isArray(view.markers)) errors.push(`${path}: markers must be an array`);
        else view.markers.forEach((m, mi) => {
          if (!m || typeof m !== 'object' || !(isNum(m.at) && m.at >= 0 && m.at <= total) || !isStr(m.label)) errors.push(`${path} marker ${mi + 1}: needs at ≤ total and a label`);
        });
      }
      if (view.legend !== undefined && !isStrArr(view.legend)) errors.push(`${path}: legend must be an array of strings`);
      if (view.axis !== undefined && !isStr(view.axis)) errors.push(`${path}: axis must be a string`);
      break;
    }
    case 'tree': {
      keysOk(view, ['kind', 'id', 'nodes', 'note'], path, errors);
      if (!Array.isArray(view.nodes) || view.nodes.length === 0) { errors.push(`${path}: nodes must be a non-empty array`); return; }
      view.nodes.forEach((node, ni) => {
        const np = `${path} node ${ni + 1}`;
        if (!node || typeof node !== 'object') { errors.push(`${np}: must be an object`); return; }
        keysOk(node, ['depth', 'kind', 'label', 'meta', 'state'], np, errors);
        if (!(isInt(node.depth) && node.depth >= 0 && node.depth <= 8)) errors.push(`${np}: depth must be an integer 0–8`);
        if (!TREE_KINDS.includes(node.kind)) errors.push(`${np}: kind must be one of ${TREE_KINDS.join(', ')}`);
        if (!isStr(node.label)) errors.push(`${np}: label is required`);
        if (node.meta !== undefined && !isStr(node.meta)) errors.push(`${np}: meta must be a string`);
        if (node.state !== undefined && !TREE_STATES.includes(node.state)) errors.push(`${np}: unknown state "${node.state}"`);
      });
      break;
    }
    case 'disk': {
      keysOk(view, ['kind', 'id', 'variant', 'tracks', 'sectors', 'hot', 'rotation', 'legend', 'blocks', 'note'], path, errors);
      if (view.legend !== undefined && !isStrArr(view.legend)) errors.push(`${path}: legend must be an array of strings`);
      if (view.variant === 'nand') {
        if (view.tracks !== undefined || view.sectors !== undefined || view.hot !== undefined) errors.push(`${path}: platter props are not valid on a NAND view`);
        if (!Array.isArray(view.blocks) || view.blocks.length === 0) { errors.push(`${path}: blocks must be a non-empty array`); return; }
        view.blocks.forEach((block, bi) => {
          const bp = `${path} block ${bi + 1}`;
          if (!block || typeof block !== 'object') { errors.push(`${bp}: must be an object`); return; }
          keysOk(block, ['label', 'sub', 'pages'], bp, errors);
          if (!isStr(block.label)) errors.push(`${bp}: label is required`);
          if (block.sub !== undefined && !isStr(block.sub)) errors.push(`${bp}: sub must be a string`);
          if (!Array.isArray(block.pages) || block.pages.length === 0) { errors.push(`${bp}: pages must be a non-empty array`); return; }
          block.pages.forEach((page, pi) => {
            const pp = `${bp} page ${pi + 1}`;
            if (!page || typeof page !== 'object') { errors.push(`${pp}: must be an object`); return; }
            keysOk(page, ['label', 'state', 'text'], pp, errors);
            if (!isStr(page.label)) errors.push(`${pp}: label is required`);
            if (!NAND_STATES.includes(page.state)) errors.push(`${pp}: state must be one of ${NAND_STATES.join(', ')}`);
            if (page.text !== undefined && !isStr(page.text)) errors.push(`${pp}: text must be a string`);
          });
        });
      } else {
        if (view.variant !== undefined) errors.push(`${path}: disk variant must be "nand" or omitted for a platter`);
        if (view.blocks !== undefined) errors.push(`${path}: blocks only apply to the nand variant`);
        const tracks = view.tracks;
        const sectors = view.sectors;
        if (!(isInt(tracks) && tracks >= 1 && tracks <= 8)) errors.push(`${path}: tracks must be 1–8`);
        if (!(isInt(sectors) && sectors >= 3 && sectors <= 24)) errors.push(`${path}: sectors must be 3–24`);
        if (!Array.isArray(view.hot) || view.hot.length === 0) errors.push(`${path}: hot must list at least one sector`);
        else view.hot.forEach((h, hi) => {
          if (!h || typeof h !== 'object' || !isInt(h.track) || !isInt(h.sector) || h.track < 0 || h.track >= tracks || h.sector < 0 || h.sector >= sectors) errors.push(`${path} hot ${hi + 1}: track/sector out of range`);
          else if (h.state !== undefined && !SECTOR_STATES.includes(h.state)) errors.push(`${path} hot ${hi + 1}: unknown state "${h.state}"`);
        });
        if (view.rotation !== undefined && !isNum(view.rotation)) errors.push(`${path}: rotation must be a number`);
      }
      break;
    }
    case 'flow': {
      keysOk(view, ['kind', 'id', 'steps', 'active', 'note'], path, errors);
      if (!Array.isArray(view.steps) || view.steps.length < 2 || view.steps.length > 10) { errors.push(`${path}: steps must hold 2–10 entries`); return; }
      view.steps.forEach((step, si) => {
        const sp = `${path} step ${si + 1}`;
        if (!step || typeof step !== 'object') { errors.push(`${sp}: must be an object`); return; }
        keysOk(step, ['n', 'label', 'detail', 'lesson', 'lessonTitle', 'tag'], sp, errors);
        if (!isStr(step.label)) errors.push(`${sp}: label is required`);
        if (step.n !== undefined && !isInt(step.n)) errors.push(`${sp}: n must be an integer`);
        if (step.detail !== undefined && !isStr(step.detail)) errors.push(`${sp}: detail must be a string`);
        if (step.tag !== undefined && !isStr(step.tag)) errors.push(`${sp}: tag must be a string`);
        if (step.lessonTitle !== undefined && !isStr(step.lessonTitle)) errors.push(`${sp}: lessonTitle must be a string`);
        if (step.lesson !== undefined) {
          const target = getLesson(step.lesson);
          if (!target) errors.push(`${sp}: lesson link "${step.lesson}" does not exist`);
          else {
            const n = LESSONS.indexOf(target) + 1;
            if (step.lessonTitle !== undefined && step.lessonTitle !== target.title) errors.push(`${sp}: lessonTitle "${step.lessonTitle}" does not match "${target.title}"`);
            if (ctx && ctx.lessonNumber === 15 && (n < 3 || n > 14)) errors.push(`${sp}: the capstone should link back to lessons 3–14, not lesson ${n}`);
          }
        }
      });
      if (!isInt(view.active) || view.active < 0 || view.active >= view.steps.length) errors.push(`${path}: active must be a step index`);
      break;
    }
    case 'costchips': {
      keysOk(view, ['kind', 'id', 'items', 'note'], path, errors);
      if (!Array.isArray(view.items) || view.items.length === 0) { errors.push(`${path}: items must be a non-empty array`); return; }
      view.items.forEach((item, ii) => {
        const ip = `${path} item ${ii + 1}`;
        if (!item || typeof item !== 'object' || !isStr(item.label) || !isStr(item.value)) { errors.push(`${ip}: needs label and value strings`); return; }
        keysOk(item, ['label', 'value', 'tone'], ip, errors);
        if (item.tone !== undefined && !TONES.includes(item.tone)) errors.push(`${ip}: tone must be one of ${TONES.join(', ')}`);
      });
      break;
    }
    case 'annotation': {
      keysOk(view, ['kind', 'id', 'items', 'note'], path, errors);
      if (!Array.isArray(view.items) || view.items.length === 0) { errors.push(`${path}: items must be a non-empty array`); return; }
      view.items.forEach((item, ii) => {
        const ip = `${path} item ${ii + 1}`;
        if (!item || typeof item !== 'object' || !isStr(item.label) || !isStr(item.text)) { errors.push(`${ip}: needs label and text strings`); return; }
        keysOk(item, ['label', 'text', 'tone'], ip, errors);
        if (item.tone !== undefined && !TONES.includes(item.tone)) errors.push(`${ip}: tone must be one of ${TONES.join(', ')}`);
      });
      break;
    }
    default:
      errors.push(`${path}: no validator for kind "${view.kind}"`);
  }
}

// ===========================================================================
// 1. Course shape

section('course shape');

const EXPECTED = [
  ['binary-numbers', 6], ['encoding-data', 6],
  ['logic-gates', 6], ['cpu-cycle', 6], ['machine-code', 6], ['cpu-caches', 6],
  ['memory-hierarchy', 6], ['ram-and-addresses', 6],
  ['disks-and-ssds', 6], ['filesystems', 6],
  ['compiling-running', 6], ['processes-threads', 6], ['kernel-syscalls', 6], ['interrupts', 6], ['putting-it-together', 7],
];
const EXPECTED_MODULES = [
  ['01', 'Bits & numbers', 2],
  ['02', 'Inside the CPU', 4],
  ['03', 'Memory', 2],
  ['04', 'Storage', 2],
  ['05', 'Programs & the OS', 5],
];

check('15 lessons exported', LESSONS.length === 15, LESSONS.length);
check('lesson ids are unique and in the expected order', sameArr(LESSONS.map((l) => l.id), EXPECTED.map(([id]) => id)), LESSONS.map((l) => l.id));
check('every lesson id is kebab-case', LESSONS.every((l) => /^[a-z][a-z0-9-]*$/.test(l.id)));
check('5 modules exported', MODULES.length === 5, MODULES.map((m) => m.id));
check('module indices, names and lesson counts match the plan', MODULES.every((m, i) => m.index === EXPECTED_MODULES[i][0] && m.name === EXPECTED_MODULES[i][1] && m.lessons.length === EXPECTED_MODULES[i][2]), MODULES.map((m) => `${m.index} ${m.name} ${m.lessons.length}`));
const flatModuleLessons = MODULES.flatMap((m) => m.lessons);
check('every lesson appears in exactly one module, in course order', sameArr(flatModuleLessons, LESSONS.map((l) => l.id)), flatModuleLessons);
check('module ids are unique', new Set(MODULES.map((m) => m.id)).size === MODULES.length);
check('getLesson resolves every id and returns null otherwise', LESSONS.every((l) => getLesson(l.id) === l) && getLesson('nope') === null);
check('lessonPosition is consistent for every lesson', LESSONS.every((l) => {
  const pos = lessonPosition(l);
  return pos.module && pos.module.lessons[pos.indexInModule - 1] === l.id && pos.countInModule === pos.module.lessons.length;
}));

let totalSteps = 0;
let totalViews = 0;

for (const lesson of LESSONS) {
  const expectedSteps = EXPECTED.find(([id]) => id === lesson.id)[1];
  const p = `lesson ${lesson.id}`;
  check(`${p}: required fields present`, isStr(lesson.title) && isStr(lesson.subtitle) && isStr(lesson.diagramLabel) && isStr(lesson.level) && isNum(lesson.minutes), Object.keys(lesson));
  check(`${p}: title is 2–9 words and subtitle is a real sentence`, words(lesson.title) >= 2 && words(lesson.title) <= 9 && lesson.subtitle.length >= 24 && lesson.subtitle.length <= 130, [lesson.title, lesson.subtitle.length]);
  check(`${p}: level and minutes in range`, ['Core', 'Working knowledge'].includes(lesson.level) && lesson.minutes >= 3 && lesson.minutes <= 20, [lesson.level, lesson.minutes]);
  check(`${p}: 3 learn bullets`, Array.isArray(lesson.learn) && lesson.learn.length === 3 && lesson.learn.every(isStr), lesson.learn);
  check(`${p}: 3 takeaways`, Array.isArray(lesson.takeaways) && lesson.takeaways.length === 3 && lesson.takeaways.every(isStr), lesson.takeaways);
  check(`${p}: one quiz with a question and a model answer`, lesson.quiz && isStr(lesson.quiz.q) && isStr(lesson.quiz.a) && lesson.quiz.q.length >= 20 && lesson.quiz.a.length >= 40, lesson.quiz);
  check(`${p}: ${expectedSteps} steps`, Array.isArray(lesson.steps) && lesson.steps.length === expectedSteps, lesson.steps && lesson.steps.length);
  totalSteps += lesson.steps.length;

  const shorts = new Set();
  lesson.steps.forEach((step, i) => {
    const sp = `${p} step ${i + 1}`;
    check(`${sp}: has title, short, body, takeaway`, isStr(step.title) && isStr(step.short) && isStr(step.body) && isStr(step.takeaway), Object.keys(step));
    check(`${sp}: title is short enough for a panel`, step.title.length <= 56, step.title.length);
    check(`${sp}: short label is a compact chip`, step.short.length >= 3 && step.short.length <= 20 && !shorts.has(step.short), step.short);
    shorts.add(step.short);
    const w = words(step.body);
    check(`${sp}: body is 35–80 words (is ${w})`, w >= 35 && w <= 80, w);
    check(`${sp}: body has a concrete number, code or rule and no raw HTML`, (/\d/.test(step.body) || /`[^`]+`/.test(step.body) || /\*\*[^*]+\*\*/.test(step.body)) && !/<[a-z/]/i.test(step.body), step.body.slice(0, 60));
    check(`${sp}: takeaway names a trade-off (≥ 8 words)`, words(step.takeaway) >= 8, words(step.takeaway));
    check(`${sp}: remember, when present, is a short line`, step.remember === undefined || (isStr(step.remember) && words(step.remember) <= 24), step.remember);
    check(`${sp}: 1–3 views`, Array.isArray(step.views) && step.views.length >= 1 && step.views.length <= 3, step.views && step.views.length);
    (step.views || []).forEach((view, vi) => {
      totalViews += 1;
      const errors = [];
      validateView(view, `${sp} view ${vi + 1}`, errors, { lessonNumber: LESSONS.indexOf(lesson) + 1 });
      check(`${sp} view ${vi + 1} (${view && view.kind}): well-formed`, errors.length === 0, errors);
    });
  });
}

section('view coverage + helpers');

const usedKinds = new Set();
for (const lesson of LESSONS) for (const step of lesson.steps) for (const view of step.views) usedKinds.add(view.kind);
check(`all ${VIEW_KIND_LIST.length} view kinds are used by the course`, VIEW_KIND_LIST.every((k) => usedKinds.has(k)), VIEW_KIND_LIST.filter((k) => !usedKinds.has(k)));
check('isInteractiveView flags editable bits and flows only', isInteractiveView({ kind: 'bits', editable: true }) === true
  && isInteractiveView({ kind: 'bits', bits: '101' }) === false
  && isInteractiveView({ kind: 'flow', steps: [] }) === true
  && isInteractiveView({ kind: 'cpu', active: [], phase: 'idle' }) === false
  && isInteractiveView(null) === false);

// ===========================================================================
// 3. Search index

section('search');

const index = buildSearchIndex();
const lessonItems = index.filter((i) => i.type === 'Lesson').length;
const stepItems = index.filter((i) => i.type === 'Step').length;
const practiceItems = index.filter((i) => i.type === 'Playground' || i.type === 'Drill').length;
check(`search index builds: 15 lessons + ${totalSteps} steps + 2 practice pages = ${index.length} items`, lessonItems === 15 && stepItems === totalSteps && practiceItems === 2 && index.length === 15 + totalSteps + 2, { lessonItems, stepItems, practiceItems });
check('every search item has a valid href', index.every((i) => {
  const m = /^#\/lesson\/([a-z0-9-]+)\/(\d+)$/.exec(i.href);
  if (m) { const l = getLesson(m[1]); return l && Number(m[2]) >= 1 && Number(m[2]) <= l.steps.length; }
  return ['#/playground/cpu', '#/drill/intuition'].includes(i.href);
}), index.filter((i) => !/^#\/(lesson|playground|drill)\//.test(i.href)).map((i) => i.href));

const locality = searchIndex(index, 'locality', 40);
check('search "locality" finds the cache lesson and its steps', locality.length >= 4 && locality.some((h) => h.item.href === '#/lesson/cpu-caches/1') && locality.some((h) => h.item.type === 'Step' && h.item.href.startsWith('#/lesson/cpu-caches/')), locality.slice(0, 6).map((h) => `${h.item.type}:${h.item.title}`));
check('search "locality" ranks the locality lesson or one of its steps first', ['Lesson', 'Step'].includes(locality[0].item.type) && locality[0].item.href.startsWith('#/lesson/cpu-caches/'), locality[0] && locality[0].item.title);

const syscall = searchIndex(index, 'syscall', 40);
check('search "syscall" finds lesson 13 steps', syscall.length >= 3 && syscall.some((h) => h.item.href.startsWith('#/lesson/kernel-syscalls/')), syscall.slice(0, 6).map((h) => `${h.item.type}:${h.item.title}`));
check('search "syscall" returns a kernel-syscalls item in the top two', syscall.slice(0, 2).some((h) => h.item.href.startsWith('#/lesson/kernel-syscalls/')), syscall.slice(0, 3).map((h) => `${h.item.type}:${h.item.title}`));

const two = searchIndex(index, "two's complement", 10);
check('search tolerates straight vs curly apostrophes ("two\'s complement")', two.length >= 2 && two.some((h) => h.item.href.startsWith('#/lesson/binary-numbers/')), two.map((h) => h.item.title));
const quoted = searchIndex(index, 'interrupt', 40);
check('search "interrupt" surfaces the interrupts lesson and the capstone', quoted.some((h) => h.item.href.startsWith('#/lesson/interrupts/')) && quoted.some((h) => h.item.href.startsWith('#/lesson/putting-it-together/')), quoted.slice(0, 6).map((h) => h.item.title));
check('practice pages are searchable', searchIndex(index, 'playground', 20).some((h) => h.item.href === '#/playground/cpu') && searchIndex(index, 'intuition', 20).some((h) => h.item.href === '#/drill/intuition'));
check('every lesson title finds its own lesson', LESSONS.every((l) => searchIndex(index, l.title, 300).some((h) => h.item.type === 'Lesson' && h.item.href === `#/lesson/${l.id}/1`)), LESSONS.filter((l) => !searchIndex(index, l.title, 300).some((h) => h.item.type === 'Lesson' && h.item.href === `#/lesson/${l.id}/1`)).map((l) => l.title));
check('every step is reachable by searching its title', LESSONS.every((l) => l.steps.every((s, i) => searchIndex(index, s.title, 300).some((h) => h.item.type === 'Step' && h.item.href === `#/lesson/${l.id}/${i + 1}`))));
check('empty query returns nothing', searchIndex(index, '', 20).length === 0 && searchIndex(index, '   ', 20).length === 0);
check('markup-like queries match nothing and are treated as plain text', searchIndex(index, '<img src=x onerror=alert(1)>', 20).length === 0 && searchIndex(index, '<script>', 20).length === 0);
check('limit is respected', searchIndex(index, 'the', 5).length <= 5 && searchIndex(index, 'the', 5).length > 0);
check('results are sorted by score (non-increasing)', searchIndex(index, 'memory', 40).every((h, i, arr) => i === 0 || arr[i - 1].score >= h.score));

// ===========================================================================
// 4. Drill bank

section('drill bank');

check('8 drill scenarios with unique ids', DRILL_QUESTIONS.length === 8 && new Set(DRILL_QUESTIONS.map((q) => q.id)).size === 8, DRILL_QUESTIONS.map((q) => q.id));
check('every scenario has 3–4 options with exactly one best answer', DRILL_QUESTIONS.every((q) => q.options.length >= 3 && q.options.length <= 4 && q.options.filter((o) => o.verdict === 'best').length === 1), DRILL_QUESTIONS.map((q) => [q.id, q.options.length]));
check('every option verdict is best / ok / weak and has a note', DRILL_QUESTIONS.every((q) => q.options.every((o) => ['best', 'ok', 'weak'].includes(o.verdict) && isStr(o.label) && isStr(o.note) && o.note.length >= 30)), DRILL_QUESTIONS.flatMap((q) => q.options.filter((o) => !isStr(o.note) || o.note.length < 30).map((o) => `${q.id}: ${o.label}`)));
check('at least one scenario offers an acceptable (half-credit) option', DRILL_QUESTIONS.some((q) => q.options.some((o) => o.verdict === 'ok')));
check('every scenario has a topic, a question and a model answer', DRILL_QUESTIONS.every((q) => isStr(q.topic) && isStr(q.title) && isStr(q.why) && q.why.length >= 80), DRILL_QUESTIONS.filter((q) => !isStr(q.why) || q.why.length < 80).map((q) => q.id));
check('the drill covers the eight required topics', ['Binary', 'Floating point', 'Caches', 'Latency', 'Syscalls', 'SSDs', 'Threads', 'JIT compilation'].every((t) => DRILL_QUESTIONS.some((q) => q.topic === t)), DRILL_QUESTIONS.map((q) => q.topic));

// ===========================================================================
// 5. CPU model (js/cpu.js)

section('CPU model');

const OPS = ['MOV', 'LOAD', 'STORE', 'ADD', 'SUB', 'MUL', 'JMP', 'JZ', 'HALT'];
check('constants: 256 bytes, 4 registers, step cap 2000', cpu.MEM_SIZE === 256 && cpu.NUM_REGS === 4 && cpu.MAX_STEPS === 2000 && sameArr(cpu.REG_NAMES, ['R0', 'R1', 'R2', 'R3']), [cpu.MEM_SIZE, cpu.NUM_REGS, cpu.MAX_STEPS, cpu.REG_NAMES]);
check(`ISA documents exactly the required operations (${OPS.join(', ')})`, sameArr([...new Set(cpu.ISA.map((r) => r.op))].sort(), [...OPS].sort()) && cpu.ISA.every((r) => isStr(r.syntax) && isStr(r.effect) && typeof r.setsZ === 'boolean'), cpu.ISA.map((r) => r.op));
check('step-limit message is the one the UI shows', /step limit reached/i.test(cpu.LIMIT_MESSAGE) && /infinite loop/i.test(cpu.LIMIT_MESSAGE), cpu.LIMIT_MESSAGE);

const run = (source, mem, opts) => {
  const asm = cpu.assemble(source);
  if (!asm.ok) return { asm };
  const machine = cpu.createCPU(asm.program, { mem, ...(opts || {}) });
  const result = cpu.runCPU(machine);
  return { asm, machine, result };
};

// --- presets
check('three presets are exported', cpu.PRESETS.length === 3 && cpu.PRESETS.every((p) => isStr(p.id) && isStr(p.name) && isStr(p.source) && p.expect), cpu.PRESETS.map((p) => p.id));
check('preset ids are unique', new Set(cpu.PRESETS.map((p) => p.id)).size === 3);

for (const preset of cpu.PRESETS) {
  const asm = cpu.assemble(preset.source);
  if (!check(`preset "${preset.name}": assembles cleanly`, asm.ok && asm.errors.length === 0, asm.errors)) continue;
  check(`preset "${preset.name}": instruction count matches the reference (${preset.expect.instructions})`, asm.program.length === preset.expect.instructions, asm.program.length);
  const machine = cpu.createCPU(asm.program, { mem: preset.mem });
  const result = cpu.runCPU(machine);
  check(`preset "${preset.name}": runs to HALT in ${preset.expect.steps} steps`, result.halted === true && result.limitHit === false && result.steps === preset.expect.steps && /^HALT/.test(result.message), { steps: result.steps, halted: result.halted, limitHit: result.limitHit, message: result.message });
  check(`preset "${preset.name}": final registers match [${preset.expect.regs.join(', ')}]`, sameArr(machine.regs, preset.expect.regs), machine.regs);
  check(`preset "${preset.name}": zero flag is ${preset.expect.z}`, machine.z === preset.expect.z, machine.z);
  const memOk = Object.entries(preset.expect.mem).every(([addr, val]) => machine.mem[Number(addr)] === val);
  check(`preset "${preset.name}": final memory matches ${JSON.stringify(preset.expect.mem)}`, memOk, Object.keys(preset.expect.mem).map((a) => [a, machine.mem[Number(a)]]));
  check(`preset "${preset.name}": log has one line per executed step`, result.logs.length === preset.expect.steps && result.logs[0].includes('FETCH [0]') && result.logs[result.logs.length - 1].includes('EXECUTE halted'), [result.logs.length, result.logs[0], result.logs[result.logs.length - 1]]);

  // stepping one cycle at a time must reach the identical final state
  const manual = cpu.createCPU(asm.program, { mem: preset.mem });
  let guard = 0;
  let last = null;
  while (!manual.halted && guard < cpu.MAX_STEPS + 5) { last = cpu.stepCPU(manual); guard += 1; }
  check(`preset "${preset.name}": stepCPU loop reaches the same final state`, manual.halted && manual.steps === machine.steps && sameArr(manual.regs, machine.regs) && manual.z === machine.z && Object.entries(preset.expect.mem).every(([a, v]) => manual.mem[Number(a)] === v) && last && last.ok && last.halted, { steps: manual.steps, regs: manual.regs });
  if (preset.id === 'copy-a-block') {
    const copies = [0, 1, 2, 3].every((i) => machine.mem[252 + i] === machine.mem[i] && machine.mem[i] === [11, 22, 33, 44][i]);
    check('preset "Copy a memory block": mem[0..3] is copied byte-for-byte to mem[252..255] and the source is untouched', copies, [0, 1, 2, 3].map((i) => [machine.mem[i], machine.mem[252 + i]]));
  }
  if (preset.id === 'double-a-number') {
    check('preset "Double a number": reads seed 7 from mem[0], writes 14 to mem[1]', machine.mem[0] === 7 && machine.mem[1] === 14, [machine.mem[0], machine.mem[1]]);
  }
  if (preset.id === 'count-to-10') {
    check('preset "Count to 10": loop body runs ten times and stores 10 at mem[0]', machine.mem[0] === 10 && machine.regs[0] === 10 && machine.regs[2] === 0, [machine.mem[0], machine.regs]);
  }
}

// --- infinite loop
{
  const asm = cpu.assemble('loop:\n  JMP loop\n');
  check('infinite loop: assembles to one JMP instruction', asm.ok && asm.program.length === 1 && asm.program[0].op === 'JMP' && asm.program[0].imm === 0, asm.errors);
  const machine = cpu.createCPU(asm.program);
  const result = cpu.runCPU(machine);
  check(`infinite loop: halts at the ${cpu.MAX_STEPS}-step cap with the limit message`, result.halted === true && result.limitHit === true && result.steps === cpu.MAX_STEPS && machine.steps === cpu.MAX_STEPS && result.message === cpu.LIMIT_MESSAGE, { steps: result.steps, halted: result.halted, limitHit: result.limitHit, message: result.message });
  check('infinite loop: the message asks about an infinite loop', /infinite loop\?/i.test(result.message));
  const again = cpu.stepCPU(machine);
  check('infinite loop: further steps are refused without advancing the count', again.ok === false && again.limitHit === true && again.message === cpu.LIMIT_MESSAGE && machine.steps === cpu.MAX_STEPS, { ok: again.ok, steps: machine.steps, message: again.message });
  const custom = cpu.createCPU(asm.program, { maxSteps: 50 });
  const r2 = cpu.runCPU(custom);
  check('infinite loop: a custom maxSteps cap is honoured', r2.limitHit === true && custom.steps === 50 && r2.message === cpu.LIMIT_MESSAGE, { steps: custom.steps, limitHit: r2.limitHit });
}

// --- invalid programs
const BAD_PROGRAMS = [
  ['unknown opcode (line 2)', 'MOV R0, 1\nFROB R0, 1\nHALT', /Unknown instruction "FROB"/, 2],
  ['unknown instruction in a single line', 'NOPE', /Unknown instruction/, 1],
  ['register out of range', 'MOV R9, 5\nHALT', /not a register — use R0 to R3/, 1],
  ['immediate above 255', 'MOV R1, 300\nHALT', /out of range \(0–255\)/, 1],
  ['negative immediate', 'MOV R1, -1\nHALT', /out of range \(0–255\)/, 1],
  ['non-numeric immediate', 'MOV R1, seven\nHALT', /must be a number from 0 to 255/, 1],
  ['address above 255 (store)', 'MOV R1, 2\nSTORE [256], R1\nHALT', /Address 256 is out of range \(0–255\)/, 2],
  ['address below 0 (load)', 'LOAD R1, [-1]\nHALT', /Address -1 is out of range/, 1],
  ['hex address above 255', 'LOAD R1, [0x100]\nHALT', /Address 256 is out of range/, 1],
  ['missing brackets on an address', 'LOAD R1, 40\nHALT', /square brackets/, 1],
  ['missing second operand', 'ADD R1\nHALT', /ADD expects 2 operands, got 1/, 1],
  ['too many operands', 'ADD R1, R2, R3\nHALT', /ADD expects 2 operands, got 3/, 1],
  ['operands on HALT', 'HALT R1', /HALT expects 0 operands, got 1/, 1],
  ['MOV with a register as immediate', 'MOV R1, R2\nHALT', /MOV operand 2 must be a number from 0 to 255/, 1],
  ['jump to an undefined label', 'JMP nowhere\nHALT', /Unknown label "nowhere"/, 1],
  ['jump target outside the program', 'MOV R0, 1\nJMP 99\nHALT', /outside the program \(valid addresses: 0–2\)/, 2],
  ['duplicate label', 'loop:\nMOV R0, 1\nloop:\nHALT', /Label "loop" is already defined on line 1/, 3],
  ['empty program', '', /program is empty/, 0],
  ['comment-only program', '; nothing here\n   ; still nothing\n', /program is empty/, 0],
  ['a trailing comma is not a mnemonic', 'HALT,', /Unknown instruction "HALT,"/, 1],
];

for (const [name, source, pattern, line] of BAD_PROGRAMS) {
  const res = cpu.assemble(source);
  const ok = res && res.ok === false && Array.isArray(res.errors) && res.errors.length > 0 && res.program.length === 0
    && res.errors.some((e) => pattern.test(e.message) && (line === 0 || e.line === line));
  check(`invalid program rejected cleanly: ${name}`, ok, res && res.errors);
}

{
  const res = cpu.assemble(null);
  check('invalid input rejected cleanly: non-string source does not throw', res && res.ok === false && res.errors.length === 1 && /must be text/.test(res.errors[0].message), res && res.errors);
  let threw = false;
  try { cpu.assemble('MOV R0, 1\nWHAT\nHALT'); } catch { threw = true; }
  check('assemble never throws on bad input', threw === false);
  const tooLong = cpu.assemble(Array.from({ length: 257 }, () => 'HALT').join('\n'));
  check('256-instruction program limit is enforced (257 rejected)', tooLong.ok === false && tooLong.errors.some((e) => /too long — the limit is 256 instructions/.test(e.message)), tooLong.errors);
  const atLimit = cpu.assemble(Array.from({ length: 256 }, () => 'HALT').join('\n'));
  check('a 256-instruction program assembles', atLimit.ok === true && atLimit.program.length === 256, atLimit.errors && atLimit.errors.slice(0, 2));
  const multi = cpu.assemble('MOV R1, 300\nFROB R1\nHALT');
  check('multiple errors are all reported in line order', multi.ok === false && multi.errors.length === 2 && multi.errors[0].line === 1 && multi.errors[1].line === 2, multi.errors);
}

// --- memory bounds
{
  const r = run('MOV R0, 200\nSTORE [255], R0\nLOAD R1, [255]\nSTORE [0], R1\nHALT');
  check('memory bounds: 0 and 255 are valid addresses and round-trip', r.asm.ok && r.machine.mem[255] === 200 && r.machine.regs[1] === 200 && r.machine.mem[0] === 200 && r.machine.mem.length === 256, r.machine && [r.machine.mem[255], r.machine.regs, r.machine.mem[0]]);

  const stepAsm = cpu.assemble('MOV R1, 5\nSTORE [100], R1\nHALT');
  const m = cpu.createCPU(stepAsm.program);
  const e0 = cpu.stepCPU(m);
  const e1 = cpu.stepCPU(m);
  const e2 = cpu.stepCPU(m);
  check('stepCPU event: MOV reports the register change, address, text and log', e0.ok && e0.op === 'MOV' && e0.addr === 0 && e0.text === 'MOV R1, 5' && sameArr(e0.regs, [0, 5, 0, 0]) && e0.regChanges.length === 1 && e0.regChanges[0].reg === 1 && e0.regChanges[0].to === 5 && /FETCH \[0\] MOV R1, 5 → DECODE → EXECUTE R1 = 5/.test(e0.log), e0);
  check('stepCPU event: STORE reports mem[100] changing 0 → 5 and leaves Z alone', e1.ok && e1.op === 'STORE' && e1.memChanges.length === 1 && e1.memChanges[0].addr === 100 && e1.memChanges[0].from === 0 && e1.memChanges[0].to === 5 && e1.z === false && m.mem[100] === 5, e1);
  check('stepCPU event: HALT stops with pcAfter unchanged and reports the step count', e2.ok && e2.op === 'HALT' && e2.halted === true && e2.pcAfter === 2 && e2.steps === undefined && m.steps === 3 && /HALT — stopped after 3 steps\./.test(e2.message), e2);
  const after = cpu.stepCPU(m);
  check('stepCPU on a halted machine does nothing and says so', after.ok === false && after.halted === true && after.message === 'The CPU is halted. Press Reset to run again.' && m.steps === 3, after.message);

  const seeded = cpu.createCPU([], { mem: { 5: 300, 256: 9, '-1': 7, nope: 1, 12: 34 } });
  check('createCPU memory seed is masked to a byte and out-of-range keys are ignored', seeded.mem[5] === 44 && seeded.mem[12] === 34 && seeded.mem.length === 256 && seeded.mem[0] === 0 && seeded.mem[255] === 0, [seeded.mem[5], seeded.mem[12]]);

  const indexed = run('MOV R1, 77\nMOV R3, 255\nSTORE [R3], R1\nLOAD R2, [R3]\nMOV R0, 0\nSTORE [R0], R2\nHALT');
  check('indexed addressing: STORE [R3], R1 with R3 = 255 writes mem[255]; LOAD R2, [R3] reads it back', indexed.asm.ok && indexed.machine.mem[255] === 77 && indexed.machine.regs[2] === 77 && indexed.machine.mem[0] === 77, indexed.asm.ok ? [indexed.machine.mem[255], indexed.machine.regs, indexed.machine.mem[0]] : indexed.asm.errors);

  const noHalt = cpu.assemble('MOV R0, 1');
  const m3 = cpu.createCPU(noHalt.program);
  const s0 = cpu.stepCPU(m3);
  const s1 = cpu.stepCPU(m3);
  check('running past the last instruction halts cleanly instead of reading out of bounds', s0.ok && !s0.halted && s1.halted === true && /past the last instruction/.test(s1.message) && m3.pc === 1 && m3.steps === 1, [s0.halted, s1.halted, s1.message]);
  const m4 = cpu.createCPU(noHalt.program);
  const rr = cpu.runCPU(m4);
  check('runCPU on a program without HALT ends halted, not looping', rr.halted === true && rr.limitHit === false && /past the last instruction/.test(rr.message), rr.message);
}

// --- arithmetic, flags, control flow, syntax
{
  const wrap = run('MOV R0, 255\nMOV R1, 1\nADD R0, R1\nHALT');
  check('ADD wraps mod 256: 255 + 1 = 0 and sets Z', wrap.machine.regs[0] === 0 && wrap.machine.z === true && /wraps mod 256/.test(wrap.result.logs[2]), [wrap.machine.regs, wrap.machine.z, wrap.result.logs[2]]);
  const under = run('MOV R0, 0\nMOV R1, 1\nSUB R0, R1\nHALT');
  check('SUB wraps mod 256: 0 − 1 = 255 and leaves Z clear', under.machine.regs[0] === 255 && under.machine.z === false, [under.machine.regs[0], under.machine.z]);
  const mul = run('MOV R0, 16\nMOV R1, 16\nMUL R0, R1\nHALT');
  check('MUL wraps mod 256: 16 × 16 = 0 and sets Z', mul.machine.regs[0] === 0 && mul.machine.z === true, [mul.machine.regs[0], mul.machine.z]);
  const mulOk = run('MOV R0, 7\nMOV R1, 6\nMUL R0, R1\nHALT');
  check('MUL multiplies: 7 × 6 = 42', mulOk.machine.regs[0] === 42 && mulOk.machine.z === false, mulOk.machine.regs);

  const zTaken = run('MOV R0, 0\nJZ skip\nMOV R1, 1\nskip:\nHALT');
  check('JZ jumps when Z = 1 (skips the next instruction)', zTaken.asm.ok && zTaken.machine.regs[1] === 0 && zTaken.machine.regs[0] === 0 && zTaken.machine.steps === 3, zTaken.asm.ok ? [zTaken.machine.regs, zTaken.machine.steps] : zTaken.asm.errors);
  const zNot = run('MOV R0, 1\nJZ skip\nMOV R1, 1\nskip:\nHALT');
  check('JZ falls through when Z = 0', zNot.machine.regs[1] === 1 && zNot.machine.steps === 4, [zNot.machine.regs, zNot.machine.steps]);
  const storeKeepsZ = run('MOV R1, 5\nMOV R0, 0\nSTORE [10], R1\nJZ end\nMOV R2, 9\nend:\nHALT');
  check('STORE does not touch Z (a JZ right after a STORE still sees the earlier zero)', storeKeepsZ.machine.mem[10] === 5 && storeKeepsZ.machine.regs[2] === 0 && storeKeepsZ.machine.z === true, [storeKeepsZ.machine.regs, storeKeepsZ.machine.z]);

  const syntax = run('start: mov r0, 0x0A ; ten\n  add r0, r0\n  jmp fin\n  mov r3, 99\nfin: halt\n');
  check('labels, comments, hex immediates and lowercase mnemonics all assemble', syntax.asm.ok && sameArr(syntax.machine.regs, [20, 0, 0, 0]) && syntax.machine.steps === 4, syntax.asm.ok ? [syntax.machine.regs, syntax.machine.steps] : syntax.asm.errors);
  check('assembled text is canonical (upper-case opcode, decimal immediate)', syntax.asm.ok && syntax.asm.program[0].text === 'MOV R0, 10' && syntax.asm.program[2].text === 'JMP 4', syntax.asm.ok ? syntax.asm.program.map((i) => i.text) : null);
  const addrFmt = cpu.assemble('LOAD R1, [R2]\nSTORE [255], R1\nJZ 0\nHALT');
  check('assembled text formats indexed and direct operands correctly', addrFmt.ok && addrFmt.program[0].text === 'LOAD R1, [R2]' && addrFmt.program[1].text === 'STORE [255], R1' && addrFmt.program[2].text === 'JZ 0', addrFmt.ok ? addrFmt.program.map((i) => i.text) : addrFmt.errors);
  const memArg = run('MOV R1, 9\nSTORE [0x10], R1\nLOAD R2, [0x10]\nHALT');
  check('hex addresses work in brackets', memArg.asm.ok && memArg.machine.mem[16] === 9 && memArg.machine.regs[2] === 9, memArg.machine && memArg.machine.regs);
}

// ===========================================================================
// Summary

const totalChecks = passed + failures.length;
console.log(`\n== Summary ==`);
console.log(`course: ${LESSONS.length} lessons · ${totalSteps} steps · ${totalViews} views · ${DRILL_QUESTIONS.length} drill scenarios · ${index.length} search items`);
console.log(`checks passed: ${passed} · failed: ${failures.length}`);
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach((f, i) => console.log(`${i + 1}. ${f.name}\n   ${String(typeof f.detail === 'string' ? f.detail : JSON.stringify(f.detail)).slice(0, 500)}`));
}
console.log('RESULT: ' + (failures.length === 0 ? 'PASS' : 'FAIL'));
process.exit(failures.length === 0 ? 0 : 1);
