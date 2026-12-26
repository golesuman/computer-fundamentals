// js/playground.js — CPU Playground: assemble, step and run tiny programs on the
// pure CPU model from js/cpu.js. The floor plan is the same `cpu` view the lessons use.
import { ISA, PRESETS, assemble, createCPU, stepCPU, MAX_STEPS, LIMIT_MESSAGE, hex2 } from './cpu.js';
import { buildView, createStage, renderStage } from './views.js';

const PHASE_BEAT_MS = 180;
const PHASE_TEXT = { idle: 'IDLE', fetch: 'FETCH', decode: 'DECODE', execute: 'EXECUTE', halted: 'HALTED' };
const OPS = [...new Set(ISA.map((row) => row.op))];

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

function activeFor(ev) {
  if (!ev || !ev.ok) return ['cu'];
  switch (ev.op) {
    case 'MOV': return ['regs'];
    case 'LOAD': return ['regs', 'bus', 'mem'];
    case 'STORE': return ['regs', 'bus', 'mem'];
    case 'ADD': case 'SUB': case 'MUL': return ['regs', 'alu'];
    case 'JMP': case 'JZ': return ['cu', 'pc'];
    case 'HALT': return ['cu'];
    default: return [];
  }
}

export function mountPlayground(root) {
  root.innerHTML = `
    <header class="page-top">
      <p class="eyebrow">Playground · a tiny machine you can drive</p>
      <h1 class="page-title" id="pgTitle" tabindex="-1">CPU Playground</h1>
      <p class="page-sub">Write a few lines of assembly, then step the fetch–decode–execute cycle or run to HALT. Registers, the zero flag, the program counter and all 256 bytes of memory are live.</p>
      <ul class="meta-chips" aria-label="Playground facts">
        <li class="meta-chip"><span>4 registers · 256 bytes</span></li>
        <li class="meta-chip"><span>${OPS.length} instructions</span></li>
        <li class="meta-chip"><span>step cap ${MAX_STEPS.toLocaleString('en-US')}</span></li>
      </ul>
    </header>

    <div class="pg-grid">
      <div class="pg-col">
        <section class="pg-card" aria-labelledby="pgProgramTitle">
          <div class="pg-card-head">
            <h2 id="pgProgramTitle">Program</h2>
            <span class="pg-card-sub">one instruction per line · labels end with “:” · comments start with “;”</span>
          </div>
          <div class="pg-presets" role="group" aria-label="Example programs">
            ${PRESETS.map((p) => `<button type="button" class="pg-preset" data-preset="${esc(p.id)}" aria-pressed="false">${esc(p.name)}</button>`).join('')}
          </div>
          <p class="pg-blurb" id="pgBlurb"></p>
          <div class="pg-editor" id="pgEditor">
            <pre class="pg-gutter" id="pgGutter" aria-hidden="true"></pre>
            <textarea id="pgSource" aria-label="Assembly source code" aria-describedby="pgBlurb pgErrors" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"></textarea>
          </div>
          <div class="pg-errors" id="pgErrors" role="alert" hidden></div>
          <div class="pg-controls">
            <button type="button" class="btn btn-soft" id="pgAssemble">Assemble</button>
            <button type="button" class="btn btn-primary" id="pgStep">Step</button>
            <button type="button" class="btn btn-soft" id="pgRun">Run</button>
            <button type="button" class="btn btn-soft" id="pgPause" disabled>Pause</button>
            <button type="button" class="btn btn-ghost" id="pgReset">Reset</button>
            <label class="pg-speed" for="pgSpeed">Speed
              <select id="pgSpeed" class="pg-select">
                <option value="0.5">0.5×</option>
                <option value="1" selected>1×</option>
                <option value="2">2×</option>
              </select>
            </label>
          </div>
          <p class="pg-msg" id="pgMsg" role="status" aria-live="polite"></p>
        </section>

        <section class="pg-card" aria-labelledby="pgMachineTitle">
          <div class="pg-card-head">
            <h2 id="pgMachineTitle">The machine</h2>
            <div class="pg-stats" aria-label="Machine state">
              <span class="pg-stat"><span class="pg-stat-k">Phase</span><span class="pg-stat-v" id="pgStatPhase">IDLE</span></span>
              <span class="pg-stat"><span class="pg-stat-k">Steps</span><span class="pg-stat-v" id="pgStatSteps">0</span></span>
              <span class="pg-stat"><span class="pg-stat-k">PC</span><span class="pg-stat-v" id="pgStatPc">0</span></span>
              <span class="pg-stat"><span class="pg-stat-k">Z</span><span class="pg-stat-v" id="pgStatZ">0</span></span>
            </div>
          </div>
          <div class="pg-cpu" id="pgCpu"></div>
          <div class="pg-mem-head">
            <h3 id="pgMemTitle">Memory · 256 bytes</h3>
            <span class="pg-mem-legend">hex values · changed cells flash</span>
          </div>
          <div class="pg-mem" id="pgMem" role="img" aria-label="256 bytes of memory as a 16 by 16 grid of hex values"></div>
        </section>
      </div>

      <aside class="pg-side">
        <section class="pg-panel" aria-labelledby="pgIsaTitle">
          <h2 class="pg-label" id="pgIsaTitle">Instruction set</h2>
          <table class="pg-isa">
            <thead><tr><th scope="col">Syntax</th><th scope="col">Effect</th><th scope="col">Z</th></tr></thead>
            <tbody>
              ${ISA.map((row) => `<tr><td>${esc(row.syntax)}</td><td>${esc(row.effect)}</td><td>${row.setsZ ? 'sets' : '—'}</td></tr>`).join('')}
            </tbody>
          </table>
          <div class="pg-hint">
            <ul>
              <li>Registers hold 0–255 and arithmetic wraps mod 256. <code>PC</code> counts instruction slots from 0.</li>
              <li><code>MOV Rd, imm</code> loads a constant; <code>LOAD</code> reads memory. <code>[addr]</code> takes a number or a register such as <code>[R1]</code>.</li>
              <li>Jump targets are a label name or a slot number. <code>JZ</code> jumps when the zero flag is set.</li>
              <li>Run stops at <code>HALT</code> or after ${MAX_STEPS.toLocaleString('en-US')} steps.</li>
            </ul>
          </div>
        </section>

        <section class="pg-card pg-log-card" aria-labelledby="pgLogTitle">
          <div class="pg-card-head">
            <h2 id="pgLogTitle">Event log</h2>
            <span class="pg-card-sub">one line per cycle</span>
          </div>
          <div class="pg-log" id="pgLog" role="log" aria-label="Event log" tabindex="0"></div>
        </section>
      </aside>
    </div>`;

  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => Array.from(root.querySelectorAll(sel));
  const sourceEl = $('#pgSource');
  const gutterEl = $('#pgGutter');
  const editorEl = $('#pgEditor');
  const blurbEl = $('#pgBlurb');
  const errorsEl = $('#pgErrors');
  const msgEl = $('#pgMsg');
  const stepBtn = $('#pgStep');
  const runBtn = $('#pgRun');
  const pauseBtn = $('#pgPause');
  const assembleBtn = $('#pgAssemble');
  const resetBtn = $('#pgReset');
  const speedEl = $('#pgSpeed');
  const statPhase = $('#pgStatPhase');
  const statSteps = $('#pgStatSteps');
  const statPc = $('#pgStatPc');
  const statZ = $('#pgStatZ');
  const memEl = $('#pgMem');
  const logEl = $('#pgLog');
  const cpuHolder = $('#pgCpu');
  const cpuStage = createStage(cpuHolder);

  const pg = {
    presetId: PRESETS[0].id,
    program: [],
    source: null,       // textarea contents that produced `program`
    memSeed: { ...(PRESETS[0].mem || {}) },
    cpu: null,
    phase: 'idle',
    phaseNote: '',
    active: [],
    ir: '—',
    alu: '',
    aluSub: '',
    changedMem: new Set(),
    logLines: [],
    running: false,
    runGen: 0,
    runTicks: 0,
    busy: false,
    timers: new Set(),
  };

  function later(fn, ms) {
    const id = window.setTimeout(() => { pg.timers.delete(id); fn(); }, ms);
    pg.timers.add(id);
    return id;
  }

  function clearTimers() {
    for (const id of pg.timers) window.clearTimeout(id);
    pg.timers.clear();
  }

  const readSource = () => sourceEl.value;

  function currentPreset() {
    return PRESETS.find((p) => p.id === pg.presetId) || PRESETS[0];
  }

  // -- status, errors, gutter -------------------------------------------------

  function setMsg(text, tone = '') {
    msgEl.textContent = text;
    msgEl.classList.toggle('is-error', tone === 'error');
    msgEl.classList.toggle('is-ok', tone === 'ok');
  }

  function showErrors(errors) {
    if (!errors.length) {
      errorsEl.hidden = true;
      errorsEl.textContent = '';
      editorEl.classList.remove('is-invalid');
      sourceEl.setAttribute('aria-invalid', 'false');
      return;
    }
    errorsEl.hidden = false;
    editorEl.classList.add('is-invalid');
    sourceEl.setAttribute('aria-invalid', 'true');
    const items = errors.map((e) => `<li>${e.line ? `<strong>line ${e.line}</strong> ` : ''}${esc(e.message)}</li>`).join('');
    errorsEl.innerHTML = `<span class="pg-errors-title">${errors.length} error${errors.length === 1 ? '' : 's'} — nothing was assembled</span><ul>${items}</ul>`;
  }

  function syncGutter() {
    const n = Math.max(1, sourceEl.value.split('\n').length);
    const lines = [];
    for (let i = 1; i <= n; i++) lines.push(String(i));
    gutterEl.textContent = lines.join('\n');
    gutterEl.scrollTop = sourceEl.scrollTop;
  }

  // -- rendering ---------------------------------------------------------------

  function updateButtons() {
    runBtn.disabled = pg.running || pg.busy;
    pauseBtn.disabled = !pg.running;
    stepBtn.disabled = pg.running || pg.busy;
    assembleBtn.disabled = pg.busy;
    $$('.pg-preset').forEach((b) => { b.disabled = pg.busy; });
  }

  function renderCpu() {
    const cpu = pg.cpu;
    const data = {
      kind: 'cpu',
      phase: pg.phase,
      phaseNote: pg.phaseNote,
      active: pg.active,
      pc: cpu ? cpu.pc : 0,
      ir: pg.ir || '—',
      regs: cpu ? cpu.regs.slice() : [0, 0, 0, 0],
      z: cpu ? cpu.z : false,
    };
    if (pg.alu) {
      data.alu = pg.alu;
      data.aluSub = pg.aluSub || 'result + zero flag';
    }
    if (cpu && pg.phase === 'fetch') {
      data.memSub = 'instruction arrives over the bus';
    }
    renderStage(cpuStage, buildView(data));
  }

  function renderStats() {
    const cpu = pg.cpu;
    statPhase.textContent = PHASE_TEXT[pg.phase] || 'IDLE';
    statSteps.textContent = String(cpu ? cpu.steps : 0);
    statPc.textContent = cpu ? String(cpu.pc) : '—';
    statZ.textContent = cpu && cpu.z ? '1' : '0';
  }

  function renderMem() {
    const cpu = pg.cpu;
    const parts = ['<span class="pg-mem-h"></span>'];
    for (let c = 0; c < 16; c++) parts.push(`<span class="pg-mem-h">${c.toString(16).toUpperCase()}</span>`);
    for (let row = 0; row < 16; row++) {
      parts.push(`<span class="pg-mem-row">${(row * 16).toString(16).toUpperCase().padStart(2, '0')}</span>`);
      for (let col = 0; col < 16; col++) {
        const addr = row * 16 + col;
        const val = cpu ? cpu.mem[addr] : 0;
        const cls = 'pg-mem-cell' + (val ? ' is-nonzero' : '') + (pg.changedMem.has(addr) ? ' is-changed' : '');
        parts.push(`<span class="${cls}" data-addr="${addr}" title="mem[${addr}] = ${val} (0x${hex2(val)})">${hex2(val)}</span>`);
      }
    }
    memEl.innerHTML = parts.join('');
    let nonZero = 0;
    if (cpu) for (let i = 0; i < cpu.mem.length; i++) if (cpu.mem[i]) nonZero++;
    memEl.setAttribute('aria-label', `256 bytes of memory as a 16 by 16 grid of hex values. ${nonZero} non-zero byte${nonZero === 1 ? '' : 's'}.`);
  }

  function renderLog() {
    logEl.textContent = '';
    if (!pg.logLines.length) {
      const empty = document.createElement('span');
      empty.className = 'log-empty';
      empty.textContent = 'No cycles yet. Press Step to run fetch → decode → execute, or Run to go straight to HALT.';
      logEl.appendChild(empty);
      return;
    }
    pg.logLines.forEach((line, i) => {
      const el = document.createElement('span');
      el.className = 'log-line' + (i === pg.logLines.length - 1 ? ' is-latest' : '');
      el.textContent = line;
      logEl.appendChild(el);
    });
    logEl.scrollTop = logEl.scrollHeight;
  }

  function renderMachine() {
    renderCpu();
    renderStats();
    renderMem();
    renderLog();
  }

  function appendLog(text, stepNo) {
    pg.logLines.push(`#${String(stepNo).padStart(3, '0')} ${text}`);
    if (pg.logLines.length > 160) pg.logLines.shift();
  }

  // -- machine control -----------------------------------------------------------

  function stopRun() {
    pg.running = false;
    pg.runGen += 1;
    updateButtons();
  }

  function resetCPU() {
    pg.cpu = createCPU(pg.program, { mem: pg.memSeed });
    pg.phase = 'idle';
    pg.phaseNote = 'Ready. Step runs fetch → decode → execute once; Run goes to HALT.';
    pg.active = [];
    pg.ir = '—';
    pg.alu = '';
    pg.aluSub = '';
    pg.changedMem = new Set();
    pg.logLines = [];
    renderMachine();
    updateButtons();
  }

  function assembleNow(opts = {}) {
    stopRun();
    clearTimers();
    pg.busy = false;
    const res = assemble(readSource());
    if (!res.ok) {
      showErrors(res.errors);
      setMsg(`${res.errors.length} error${res.errors.length === 1 ? '' : 's'} — fix the program, then assemble again.`, 'error');
      updateButtons();
      return false;
    }
    showErrors([]);
    pg.program = res.program;
    pg.source = readSource();
    pg.busy = false;
    resetCPU();
    const n = res.program.length;
    if (opts.announce === 'preset') {
      setMsg(`Loaded “${currentPreset().name}” — ${n} instruction${n === 1 ? '' : 's'}. Press Step or Run.`, 'ok');
    } else {
      setMsg(`Assembled ${n} instruction${n === 1 ? '' : 's'}. Press Step or Run.`, 'ok');
    }
    updateButtons();
    return true;
  }

  /** Assemble first if the source changed since the last successful assemble. */
  function ensureAssembled() {
    if (!pg.cpu || pg.source === null || readSource() !== pg.source) return assembleNow();
    return true;
  }

  function loadPreset(id) {
    const preset = PRESETS.find((p) => p.id === id) || PRESETS[0];
    stopRun();
    clearTimers();
    pg.busy = false;
    pg.presetId = preset.id;
    pg.memSeed = { ...(preset.mem || {}) };
    sourceEl.value = preset.source;
    syncGutter();
    blurbEl.textContent = preset.blurb;
    $$('.pg-preset').forEach((b) => b.setAttribute('aria-pressed', b.dataset.preset === preset.id ? 'true' : 'false'));
    assembleNow({ announce: 'preset' });
  }

  /** Apply one executed cycle to the UI. `accumulate` keeps earlier flashes (run ticks). */
  function applyStep(accumulate) {
    if (!accumulate) pg.changedMem = new Set();
    const ev = stepCPU(pg.cpu);
    for (const change of ev.memChanges) pg.changedMem.add(change.addr);
    pg.ir = ev.text || pg.ir || '—';
    pg.active = activeFor(ev);
    if (ev.log) appendLog(ev.log, pg.cpu.steps);

    if (ev.op === 'ADD' || ev.op === 'SUB' || ev.op === 'MUL') {
      pg.alu = ev.message.replace(' (wraps mod 256)', '');
      pg.aluSub = `Z = ${pg.cpu.z ? 1 : 0}`;
    } else if (ev.op === 'MOV' || ev.op === 'LOAD') {
      pg.alu = '';
      pg.aluSub = '';
    }

    if (ev.limitHit) {
      pg.phase = 'halted';
      pg.phaseNote = LIMIT_MESSAGE;
      setMsg(LIMIT_MESSAGE, 'error');
    } else if (!ev.ok) {
      pg.phase = 'halted';
      pg.phaseNote = ev.message || 'The machine stopped on an error.';
      setMsg(ev.message || 'The machine stopped on an error.', 'error');
    } else if (ev.halted) {
      pg.phase = 'halted';
      pg.phaseNote = ev.message;
      setMsg(ev.message, 'ok');
    } else {
      pg.phase = 'execute';
      pg.phaseNote = ev.message;
      if (pg.running) setMsg('Running…', '');
      else setMsg('');
    }

    renderMachine();
    if (pg.cpu.halted) stopRun();
    return ev;
  }

  function doStep() {
    if (pg.busy || pg.running) return;
    if (!ensureAssembled()) return;
    const cpu = pg.cpu;
    if (!cpu) return;
    if (cpu.halted) {
      setMsg(cpu.limitHit ? LIMIT_MESSAGE : 'The CPU is halted. Press Reset to run again.', cpu.limitHit ? 'error' : '');
      return;
    }
    const ins = cpu.program[cpu.pc] || null;
    pg.busy = true;
    updateButtons();
    const beat = reducedMotion() ? 0 : PHASE_BEAT_MS;

    pg.phase = 'fetch';
    pg.active = ['pc', 'bus', 'ir'];
    pg.ir = ins ? ins.text : '—';
    pg.phaseNote = ins
      ? `PC = ${cpu.pc} goes on the address bus; “${ins.text}” comes back into IR.`
      : `PC = ${cpu.pc} is past the last instruction.`;
    pg.changedMem = new Set();
    setMsg('');
    renderMachine();

    later(() => {
      if (!pg.busy) return;
      pg.phase = 'decode';
      pg.active = ['ir', 'cu'];
      pg.phaseNote = ins
        ? `Control unit reads opcode ${ins.op} and selects the registers, ALU or bus it needs.`
        : 'Nothing to decode.';
      renderMachine();
      later(() => {
        if (!pg.busy) return;
        pg.busy = false;
        applyStep(false);
        updateButtons();
      }, beat);
    }, beat);
  }

  function runInterval() {
    const speed = Number(speedEl.value) || 1;
    return speed === 0.5 ? 240 : speed >= 2 ? 65 : 120;
  }

  function scheduleRun() {
    const gen = pg.runGen;
    later(() => {
      if (pg.running && gen === pg.runGen) runTick();
    }, runInterval());
  }

  function runTick() {
    if (!pg.running || !pg.cpu) return;
    const cpu = pg.cpu;
    if (cpu.halted) { stopRun(); return; }
    const speed = Number(speedEl.value) || 1;
    // Long runs (a loop counting toward the 2,000-step cap) sweep faster after a
    // minute's worth of ticks so the cap message arrives without a long wait.
    const perTick = pg.runTicks >= 60 ? 50 : (speed >= 2 ? 2 : 1);
    pg.runTicks += 1;
    pg.changedMem = new Set();
    for (let k = 0; k < perTick && !cpu.halted; k++) applyStep(true);
    if (cpu.halted) { updateButtons(); return; }
    pg.phase = 'execute';
    renderMachine();
    scheduleRun();
  }

  function startRun() {
    if (pg.running || pg.busy) return;
    if (!ensureAssembled()) return;
    if (!pg.cpu) return;
    if (pg.cpu.halted) resetCPU(); // Run again from the top
    pg.running = true;
    pg.runTicks = 0;
    pg.phase = 'fetch';
    pg.active = ['pc', 'bus', 'ir'];
    pg.phaseNote = 'Running: fetch → decode → execute, one cycle after another.';
    setMsg('Running…', '');
    renderMachine();
    updateButtons();
    scheduleRun();
  }

  function pauseRun() {
    if (!pg.running) return;
    stopRun();
    if (pg.cpu && !pg.cpu.halted) {
      pg.phaseNote = 'Paused. Press Run to continue, or Step to go one cycle at a time.';
      setMsg('Paused — press Run to continue, or Step for one cycle.', '');
      renderMachine();
    }
    updateButtons();
  }

  function resetNow() {
    stopRun();
    clearTimers();
    pg.busy = false;
    if (!pg.cpu || pg.source === null || readSource() !== pg.source) {
      assembleNow();
      return;
    }
    resetCPU();
    setMsg('Reset — registers and memory are back at their starting values.', 'ok');
  }

  // -- events --------------------------------------------------------------------

  stepBtn.addEventListener('click', doStep);
  runBtn.addEventListener('click', startRun);
  pauseBtn.addEventListener('click', pauseRun);
  assembleBtn.addEventListener('click', () => assembleNow());
  resetBtn.addEventListener('click', resetNow);
  $$('.pg-preset').forEach((btn) => btn.addEventListener('click', () => loadPreset(btn.dataset.preset)));
  speedEl.addEventListener('change', () => {
    if (pg.running) setMsg(`Speed ${speedEl.value}×.`, '');
  });
  sourceEl.addEventListener('input', () => {
    syncGutter();
    if (pg.source !== null && readSource() !== pg.source) showErrors([]);
    if (pg.cpu && pg.cpu.halted === false && !pg.running && !pg.busy && pg.source !== readSource()) {
      // The program in memory no longer matches the editor; say so quietly.
      setMsg('Source changed — press Assemble, or Step / Run to assemble and restart.', '');
    }
  });
  sourceEl.addEventListener('scroll', () => { gutterEl.scrollTop = sourceEl.scrollTop; });
  sourceEl.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      assembleNow();
    }
  });

  // -- boot ------------------------------------------------------------------------

  loadPreset(PRESETS[0].id);

  return function cleanup() {
    stopRun();
    clearTimers();
  };
}
