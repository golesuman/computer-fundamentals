// js/cpu.js — a pure, DOM-free model of a tiny 8-bit CPU.
// Imported by the browser (js/playground.js) and by Node (tests/validate-data.mjs).
//
// Machine facts:
//   - 4 registers: R0–R3, each holding an unsigned byte (0–255, arithmetic wraps mod 256)
//   - 1 flag: Z (set when the value written by MOV / LOAD / ADD / SUB / MUL / MUL is zero)
//   - 256 bytes of memory, addresses 0–255
//   - PC counts instructions (0-based index into the assembled program)

export const MEM_SIZE = 256;
export const NUM_REGS = 4;
export const MAX_STEPS = 2000;
export const REG_NAMES = Object.freeze(['R0', 'R1', 'R2', 'R3']);
export const LIMIT_MESSAGE = 'Step limit reached — infinite loop?';

export const ISA = Object.freeze([
  { op: 'MOV', syntax: 'MOV Rd, imm', effect: 'Rd ← imm', setsZ: true },
  { op: 'LOAD', syntax: 'LOAD Rd, [addr]', effect: 'Rd ← mem[addr]', setsZ: true },
  { op: 'LOAD', syntax: 'LOAD Rd, [Rs]', effect: 'Rd ← mem[Rs] (indexed)', setsZ: true },
  { op: 'STORE', syntax: 'STORE [addr], Rs', effect: 'mem[addr] ← Rs', setsZ: false },
  { op: 'STORE', syntax: 'STORE [Rs], Rd', effect: 'mem[Rs] ← Rd (indexed)', setsZ: false },
  { op: 'ADD', syntax: 'ADD Rd, Rs', effect: 'Rd ← (Rd + Rs) mod 256', setsZ: true },
  { op: 'SUB', syntax: 'SUB Rd, Rs', effect: 'Rd ← (Rd − Rs) mod 256', setsZ: true },
  { op: 'MUL', syntax: 'MUL Rd, Rs', effect: 'Rd ← (Rd × Rs) mod 256', setsZ: true },
  { op: 'JMP', syntax: 'JMP target', effect: 'PC ← target', setsZ: false },
  { op: 'JZ', syntax: 'JZ target', effect: 'if Z = 1, PC ← target; otherwise PC ← PC + 1', setsZ: false },
  { op: 'HALT', syntax: 'HALT', effect: 'stop the CPU', setsZ: false },
]);

const OP_SPECS = {
  MOV: {
    operands: ['reg', 'imm'],
    format: (a) => `MOV ${REG_NAMES[a.rd]}, ${a.imm}`,
  },
  LOAD: {
    operands: ['reg', 'addr'],
    format: (a) => `LOAD ${REG_NAMES[a.rd]}, [${a.addrReg >= 0 ? REG_NAMES[a.addrReg] : a.imm}]`,
  },
  STORE: {
    operands: ['addr', 'reg'],
    format: (a) => `STORE [${a.addrReg >= 0 ? REG_NAMES[a.addrReg] : a.imm}], ${REG_NAMES[a.rd]}`,
  },
  ADD: {
    operands: ['reg', 'reg'],
    format: (a) => `ADD ${REG_NAMES[a.rd]}, ${REG_NAMES[a.rs]}`,
  },
  SUB: {
    operands: ['reg', 'reg'],
    format: (a) => `SUB ${REG_NAMES[a.rd]}, ${REG_NAMES[a.rs]}`,
  },
  MUL: {
    operands: ['reg', 'reg'],
    format: (a) => `MUL ${REG_NAMES[a.rd]}, ${REG_NAMES[a.rs]}`,
  },
  JMP: { operands: ['target'], format: (a) => `JMP ${a.imm}` },
  JZ: { operands: ['target'], format: (a) => `JZ ${a.imm}` },
  HALT: { operands: [], format: () => 'HALT' },
};

const OPERAND_HINTS = {
  reg: 'a register (R0–R3)',
  imm: 'a number from 0 to 255',
  addr: 'an address in square brackets — a number like [100] or a register like [R1]',
  target: 'a label or an instruction address',
};

/** Parse a decimal or 0x-hex integer. Returns null when the text is not a number. */
function parseNumber(raw) {
  const s = raw.trim();
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
  return null;
}

function isIdentifier(raw) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw);
}

function operandError(errors, line, message) {
  errors.push({ line, message });
}

/**
 * Parse one operand for a specific instruction.
 * Returns { value } for a number/register, { label } for a jump target that still needs resolving,
 * or undefined after pushing an error.
 */
function parseOperand(kind, raw, op, position, line, errors) {
  if (raw === '') {
    operandError(errors, line, `${op} is missing operand ${position + 1}: expected ${OPERAND_HINTS[kind]}.`);
    return undefined;
  }
  if (kind === 'reg') {
    const m = /^[Rr]([0-9]+)$/.exec(raw);
    if (m) {
      const n = Number(m[1]);
      if (n < NUM_REGS) return { value: n };
      operandError(errors, line, `${raw.toUpperCase()} is not a register — use R0 to R3.`);
      return undefined;
    }
    operandError(errors, line, `${op} operand ${position + 1} must be ${OPERAND_HINTS.reg}, got "${raw}".`);
    return undefined;
  }
  if (kind === 'imm') {
    const n = parseNumber(raw);
    if (n === null) {
      operandError(errors, line, `${op} operand ${position + 1} must be a number from 0 to 255, got "${raw}".`);
      return undefined;
    }
    if (n < 0 || n > 255) {
      operandError(errors, line, `${op} immediate ${n} is out of range (0–255).`);
      return undefined;
    }
    return { value: n };
  }
  if (kind === 'addr') {
    const m = /^\[(.*)\]$/.exec(raw);
    if (!m) {
      operandError(errors, line, `${op} needs an address in square brackets, e.g. [100] — got "${raw}".`);
      return undefined;
    }
    const inner = m[1].trim();
    const regMatch = /^[Rr]([0-9]+)$/.exec(inner);
    if (regMatch) {
      const n = Number(regMatch[1]);
      if (n < NUM_REGS) return { reg: n };
      operandError(errors, line, `${inner.toUpperCase()} is not a register — use R0 to R3.`);
      return undefined;
    }
    const n = parseNumber(inner);
    if (n === null) {
      operandError(errors, line, `${op} address must be a number from 0 to 255 or a register like [R1], got "${raw}".`);
      return undefined;
    }
    if (n < 0 || n > 255) {
      operandError(errors, line, `Address ${n} is out of range (0–255) for ${op}.`);
      return undefined;
    }
    return { value: n };
  }
  if (kind === 'target') {
    const n = parseNumber(raw);
    if (n !== null) {
      if (n < 0 || n > 255) {
        operandError(errors, line, `Jump target ${n} is out of range (0–255).`);
        return undefined;
      }
      return { value: n };
    }
    if (isIdentifier(raw)) return { label: raw, raw };
    operandError(errors, line, `${op} target must be a label name or an instruction address, got "${raw}".`);
    return undefined;
  }
  operandError(errors, line, `Internal: unknown operand kind for ${op}.`);
  return undefined;
}

/**
 * Assemble source text into a program.
 * Always returns { ok, program, errors }. Never throws on bad input.
 * Errors are { line, message } with 1-based line numbers (0 = whole program).
 */
export function assemble(source) {
  const errors = [];
  const fail = () => ({ ok: false, program: [], errors });

  if (typeof source !== 'string') {
    errors.push({ line: 0, message: 'Program source must be text.' });
    return fail();
  }

  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const labels = new Map(); // lower-cased label -> { addr, line }
  const pending = []; // instruction drafts in program order
  let count = 0;

  // Pass 1: strip comments, collect labels, parse instruction drafts.
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    let text = lines[i];
    const semi = text.indexOf(';');
    if (semi >= 0) text = text.slice(0, semi);
    text = text.trim();
    if (!text) continue;

    let m;
    while ((m = /^([A-Za-z_][A-Za-z0-9_]*)\s*:(.*)$/.exec(text))) {
      const name = m[1];
      const key = name.toLowerCase();
      if (labels.has(key)) {
        errors.push({
          line: lineNo,
          message: `Label "${name}" is already defined on line ${labels.get(key).line}.`,
        });
      } else {
        labels.set(key, { addr: count, line: lineNo, name });
      }
      text = m[2].trim();
    }
    if (!text) continue;

    if (count >= MEM_SIZE) {
      errors.push({ line: lineNo, message: `The program is too long — the limit is ${MEM_SIZE} instructions.` });
      break;
    }

    const head = /^(\S+)([\s\S]*)$/.exec(text);
    const mnemonic = head[1].toUpperCase();
    const rest = head[2].trim();
    const spec = OP_SPECS[mnemonic];
    const addr = count;
    count += 1;

    if (!spec) {
      errors.push({
        line: lineNo,
        message: `Unknown instruction "${head[1]}". Valid instructions: ${Object.keys(OP_SPECS).sort().join(', ')}.`,
      });
      pending.push(null);
      continue;
    }

    const rawOperands = rest ? rest.split(',').map((part) => part.trim()) : [];
    if (rawOperands.length !== spec.operands.length) {
      const want = spec.operands.length;
      const hint = want === 0 ? 'HALT takes no operands' : ISA.find((row) => row.op === mnemonic).syntax;
      errors.push({
        line: lineNo,
        message: `${mnemonic} expects ${want} operand${want === 1 ? '' : 's'}, got ${rawOperands.length}. Write: ${hint}`,
      });
      pending.push(null);
      continue;
    }

    const draft = { addr, line: lineNo, op: mnemonic, rd: -1, rs: -1, imm: 0, addrReg: -1, labelRef: null };
    let ok = true;
    spec.operands.forEach((kind, index) => {
      const parsed = parseOperand(kind, rawOperands[index] ?? '', mnemonic, index, lineNo, errors);
      if (!parsed) {
        ok = false;
        return;
      }
      if (parsed.label !== undefined) {
        draft.labelRef = parsed;
        return;
      }
      if (parsed.reg !== undefined) {
        draft.addrReg = parsed.reg;
        return;
      }
      const value = parsed.value;
      if (kind === 'reg') {
        // STORE takes its single register as the second operand; every other
        // register-taking instruction reads operands left to right (Rd, Rs).
        if (mnemonic === 'STORE' || index === 0) draft.rd = value;
        else draft.rs = value;
      } else if (kind === 'imm' || kind === 'addr' || kind === 'target') draft.imm = value;
    });
    pending.push(ok ? draft : null);
  }

  if (pending.length === 0) {
    if (errors.length === 0) errors.push({ line: 0, message: 'The program is empty — add at least one instruction, for example HALT.' });
    return fail();
  }

  // Pass 2: resolve labels and finalize.
  const program = [];
  for (const draft of pending) {
    if (!draft) continue;
    if (draft.labelRef) {
      const key = draft.labelRef.label.toLowerCase();
      const target = labels.get(key);
      if (!target) {
        errors.push({ line: draft.line, message: `Unknown label "${draft.labelRef.raw}" in ${draft.op}.` });
        continue;
      }
      draft.imm = target.addr;
    }
    program.push(draft);
  }

  if (errors.length === 0) {
    for (const ins of program) {
      const targetsPc = ins.op === 'JMP' || ins.op === 'JZ';
      if (targetsPc && (ins.imm < 0 || ins.imm >= program.length)) {
        errors.push({
          line: ins.line,
          message: `Jump target ${ins.imm} is outside the program (valid addresses: 0–${program.length - 1}).`,
        });
      }
    }
  }

  if (errors.length > 0) {
    errors.sort((a, b) => a.line - b.line);
    return fail();
  }

  // Normalize: assign address = index, build canonical text.
  const finalProgram = program.map((ins, index) => ({
    addr: index,
    line: ins.line,
    op: ins.op,
    rd: ins.rd,
    rs: ins.rs,
    imm: ins.imm,
    addrReg: ins.addrReg,
    text: OP_SPECS[ins.op].format(ins),
  }));
  return { ok: true, program: finalProgram, errors: [] };
}

/** Create a fresh CPU state from an assembled program. */
export function createCPU(program, options = {}) {
  const memory = new Uint8Array(MEM_SIZE);
  const seed = options.mem && typeof options.mem === 'object' ? options.mem : {};
  for (const key of Object.keys(seed)) {
    const addr = Number(key);
    if (Number.isInteger(addr) && addr >= 0 && addr < MEM_SIZE) {
      memory[addr] = Number(seed[key]) & 255;
    }
  }
  return {
    regs: [0, 0, 0, 0],
    pc: 0,
    z: false,
    mem: memory,
    program: Array.isArray(program) ? program : [],
    halted: false,
    limitHit: false,
    steps: 0,
    maxSteps: Number.isInteger(options.maxSteps) && options.maxSteps > 0 ? options.maxSteps : MAX_STEPS,
    error: null,
  };
}

/**
 * Execute exactly one fetch → decode → execute cycle.
 * Mutates `cpu` and returns an event describing what happened.
 */
export function stepCPU(cpu) {
  const snapshot = {
    ok: false,
    halted: true,
    limitHit: false,
    addr: -1,
    text: '',
    op: '',
    pcBefore: cpu.pc,
    pcAfter: cpu.pc,
    pc: cpu.pc,
    regs: cpu.regs.slice(),
    z: cpu.z,
    regChanges: [],
    memChanges: [],
    log: '',
    message: '',
  };

  if (cpu.halted) {
    return {
      ...snapshot,
      limitHit: cpu.limitHit,
      message: cpu.limitHit ? LIMIT_MESSAGE : 'The CPU is halted. Press Reset to run again.',
    };
  }

  if (cpu.steps >= cpu.maxSteps) {
    cpu.halted = true;
    cpu.limitHit = true;
    return { ...snapshot, limitHit: true, message: LIMIT_MESSAGE };
  }

  const pcBefore = cpu.pc;
  if (!Number.isInteger(pcBefore) || pcBefore < 0 || pcBefore >= cpu.program.length) {
    cpu.halted = true;
    return { ...snapshot, ok: true, message: 'PC ran past the last instruction — halted.' };
  }

  const ins = cpu.program[pcBefore];
  const regs = cpu.regs;
  const regChanges = [];
  const memChanges = [];
  let nextPc = pcBefore + 1;
  let detail = '';
  let halted = false;

  const writeReg = (index, value) => {
    const from = regs[index];
    if (from !== value) regChanges.push({ reg: index, from, to: value });
    regs[index] = value;
  };
  const applyZ = (value) => {
    cpu.z = (value & 255) === 0;
  };

  switch (ins.op) {
    case 'MOV': {
      writeReg(ins.rd, ins.imm);
      applyZ(ins.imm);
      detail = `${REG_NAMES[ins.rd]} = ${ins.imm}`;
      break;
    }
    case 'LOAD': {
      const addr = ins.addrReg >= 0 ? regs[ins.addrReg] : ins.imm;
      const value = cpu.mem[addr];
      writeReg(ins.rd, value);
      applyZ(value);
      const where = ins.addrReg >= 0 ? `${REG_NAMES[ins.addrReg]} → ${addr}` : `${addr}`;
      detail = `${REG_NAMES[ins.rd]} = mem[${where}] = ${value}`;
      break;
    }
    case 'STORE': {
      const addr = ins.addrReg >= 0 ? regs[ins.addrReg] : ins.imm;
      const value = regs[ins.rd];
      const from = cpu.mem[addr];
      if (from !== value) memChanges.push({ addr, from, to: value });
      cpu.mem[addr] = value;
      const where = ins.addrReg >= 0 ? `${REG_NAMES[ins.addrReg]} → ${addr}` : `${addr}`;
      detail = `mem[${where}] = ${value}`;
      break;
    }
    case 'ADD':
    case 'SUB':
    case 'MUL': {
      const a = regs[ins.rd];
      const b = regs[ins.rs];
      const raw = ins.op === 'ADD' ? a + b : ins.op === 'SUB' ? a - b : a * b;
      const value = ((raw % 256) + 256) % 256;
      writeReg(ins.rd, value);
      applyZ(value);
      const symbol = ins.op === 'ADD' ? '+' : ins.op === 'SUB' ? '−' : '×';
      detail = `${REG_NAMES[ins.rd]} = ${a} ${symbol} ${b} = ${value}${raw !== value ? ' (wraps mod 256)' : ''}`;
      break;
    }
    case 'JMP': {
      nextPc = ins.imm;
      detail = `PC = ${ins.imm}`;
      break;
    }
    case 'JZ': {
      if (cpu.z) {
        nextPc = ins.imm;
        detail = `Z = 1, so PC = ${ins.imm}`;
      } else {
        detail = `Z = 0, so PC = ${nextPc}`;
      }
      break;
    }
    case 'HALT': {
      halted = true;
      nextPc = pcBefore;
      detail = 'halted';
      break;
    }
    default: {
      cpu.halted = true;
      cpu.error = `Unknown opcode ${ins.op}`;
      return { ...snapshot, ok: false, message: `Unknown opcode ${ins.op}.` };
    }
  }

  cpu.pc = nextPc;
  cpu.steps += 1;
  if (halted) cpu.halted = true;

  const log = `FETCH [${pcBefore}] ${ins.text} → DECODE → EXECUTE ${detail}`;
  const message = ins.op === 'HALT'
    ? `HALT — stopped after ${cpu.steps} step${cpu.steps === 1 ? '' : 's'}.`
    : detail;

  return {
    ok: true,
    halted: cpu.halted,
    limitHit: false,
    addr: pcBefore,
    text: ins.text,
    op: ins.op,
    pcBefore,
    pcAfter: nextPc,
    pc: cpu.pc,
    regs: cpu.regs.slice(),
    z: cpu.z,
    regChanges,
    memChanges,
    log,
    message,
  };
}

/** Run until HALT, the step limit, or an error. */
export function runCPU(cpu, options = {}) {
  const requested = Number.isInteger(options.maxSteps) && options.maxSteps > 0 ? options.maxSteps : cpu.maxSteps;
  const limit = Math.min(requested, cpu.maxSteps);
  const logs = [];
  let last = null;
  let guard = 0;
  while (!cpu.halted && guard <= limit + 2) {
    last = stepCPU(cpu);
    guard += 1;
    if (last.log) logs.push(last.log);
    if (last.limitHit) break;
  }
  return {
    steps: cpu.steps,
    halted: cpu.halted,
    limitHit: cpu.limitHit,
    logs,
    message: last ? last.message : '',
  };
}

/** Two-digit uppercase hex, handy for the memory grid. */
export function hex2(n) {
  return (n & 255).toString(16).toUpperCase().padStart(2, '0');
}

/** Built-in programs. `mem` seeds the initial memory; `expect` is the reference final state. */
export const PRESETS = [
  {
    id: 'count-to-10',
    name: 'Count to 10',
    blurb: 'A loop adds 1 ten times, then stores the total at mem[0].',
    mem: {},
    source: `; Count to 10 — adds 1 ten times, then stores the total at mem[0]
MOV R0, 0        ; R0 = total
MOV R1, 1        ; R1 = the number one
MOV R2, 10       ; R2 = countdown
loop:
ADD R0, R1       ; total = total + 1
SUB R2, R1       ; countdown = countdown - 1 (sets Z at zero)
JZ done
JMP loop
done:
STORE [0], R0    ; mem[0] = 10
HALT
`,
    expect: { instructions: 9, steps: 44, regs: [10, 1, 0, 0], z: true, mem: { 0: 10 } },
  },
  {
    id: 'double-a-number',
    name: 'Double a number',
    blurb: 'Reads mem[0] (seeded with 7), doubles it, and writes mem[1].',
    mem: { 0: 7 },
    source: `; Double a number — mem[0] starts at 7, the answer goes to mem[1]
LOAD R1, [0]     ; R1 = mem[0] = 7
ADD R1, R1       ; R1 = 7 + 7 = 14
STORE [1], R1    ; mem[1] = 14
HALT
`,
    expect: { instructions: 4, steps: 4, regs: [0, 14, 0, 0], z: false, mem: { 0: 7, 1: 14 } },
  },
  {
    id: 'copy-a-block',
    name: 'Copy a memory block',
    blurb: 'A four-iteration loop copies mem[0..3] to mem[252..255]; the destination pointer wraps to 0, which ends the loop.',
    mem: { 0: 11, 1: 22, 2: 33, 3: 44 },
    source: `; Copy a memory block — mem[0..3] becomes mem[252..255]
; R2 starts at 252, so four increments wrap it to 0 and set Z.
MOV R1, 0        ; R1 = source pointer (starts at address 0)
MOV R2, 252      ; R2 = destination pointer
MOV R3, 1        ; R3 = step size
loop:
LOAD R0, [R1]    ; read one byte
STORE [R2], R0   ; write it at the destination
ADD R1, R3       ; next source
ADD R2, R3       ; next destination (wraps to 0 after four bytes)
JZ done
JMP loop
done:
HALT
`,
    expect: {
      instructions: 10,
      steps: 27,
      regs: [44, 4, 0, 1],
      z: true,
      mem: { 0: 11, 1: 22, 2: 33, 3: 44, 252: 11, 253: 22, 254: 33, 255: 44 },
    },
  },
];
