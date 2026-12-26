# Computer Fundamentals

**How computers actually work, from the ground up** — a local, static, interactive course in five modules and fifteen lessons: bits and numbers, logic gates, the fetch–decode–execute cycle, machine code, caches, the memory hierarchy, RAM and addresses, disks and SSDs, file systems, compilers and interpreters, processes and threads, system calls, interrupts, and one keypress end to end.

Every lesson is a step-through player: a live visualization on the left, a short explanation with a trade-off and a "remember" line on the right, key takeaways, a self-check question with a model answer, and a completion tick. Two practice pages sit beside the course: a **CPU Playground** (write, step and run tiny assembly programs) and a **Machine Intuition Drill** (eight scenario questions with instant best / acceptable / weak feedback).

Plain HTML, CSS and vanilla JavaScript ES modules. No build step, no runtime dependencies, no network requests, no analytics. Everything runs in your browser; progress and theme live in `localStorage`.

---

## Quick start

```bash
cd computer-fundamentals
./serve.sh              # http://localhost:8138 — pass another port: ./serve.sh 9000
# or any static file server:
python3 -m http.server 8138
```

Open the printed URL. `file://` will not work because the app uses ES modules; a static server is required. Port 8138 is the default so it never collides with the sibling course apps (8080–8082, 8137).

Requirements: a current Chrome, Firefox or Safari. The checks need Node 18+ and Python 3.9+ (see [Tests](#tests)).

### Persistence

| Key | Contents |
| --- | --- |
| `cf:progress:v1` | `{ completed: [lessonId…], last: { lesson, step } \| null, drillBest: 0–8 (½ steps) }` |
| `cf:theme` | `"light"` or `"dark"` (absent = follow `prefers-color-scheme`) |

"Reset progress" in the sidebar footer clears both the completed lessons, the last position and the drill best (after a confirm). Theme is chosen before first paint by an inline `<head>` script: saved choice → OS preference → light.

---

## Keyboard shortcuts

| Keys | Where | Action |
| --- | --- | --- |
| `←` / `→` | Lesson page | Previous / next step (on the last step, `→` jumps to Key takeaways). Ignored while typing in a field or while a dialog is open. |
| `Ctrl K` / `⌘K` | Anywhere | Open search. |
| `/` | Anywhere, when not typing | Open search. |
| `↑` `↓` | Search | Move the highlighted result. |
| `Enter` | Search | Open the highlighted result (focus lands on the lesson heading). |
| `Tab` / `Shift Tab` | Search, mobile drawer | Focus stays inside the open dialog. |
| `Esc` | Search / drawer / fullscreen | Close the dialog, drawer or faux fullscreen, and return focus. |
| `Ctrl Enter` / `⌘ Enter` | Playground editor | Assemble the program. |
| `Enter` / `Space` | Any focused button or control | Native button activation. |

Every playback control (Step, Run, Pause, Reset, presets, options, drawer) is a real `<button>`, so keyboard and screen readers get it for free.

---

## Project structure

```text
computer-fundamentals/
├─ index.html            shell: top bar, sidebar mount point, search dialog, live region, theme pre-paint script
├─ styles.css            light + dark tokens, shell, every view kind, playground, drill, responsive rules, reduced motion
├─ favicon.svg           the 2×2 “1011” mark
├─ serve.sh              python3 -m http.server on port 8138 by default
├─ package.json          npm scripts: start, validate, contrast, smoke, shots, test
├─ js/
│  ├─ app.js             router, lesson player, stage diff engine, search, theme, drawer, progress, keyboard
│  ├─ lessons.js         the course as pure data (5 modules · 15 lessons · 91 steps) + search index
│  ├─ views.js           tiny virtual-DOM builder: view object → vnode tree, diffed in place; 12 view kinds
│  ├─ cpu.js             PURE CPU model (assemble, createCPU, stepCPU, runCPU, presets) — runs in Node and browser
│  ├─ playground.js      CPU Playground page (editor, controls, CPU floor plan, memory grid, event log)
│  └─ drill.js           8 drill scenarios (pure data) + drill UI
├─ tests/
│  ├─ validate-data.mjs  schema, view shapes, search index, drill bank, CPU-model tests
│  ├─ contrast.mjs       WCAG contrast sweep over tokens and real text/background pairs, both themes
│  └─ smoke.py           CDP-driven headless-Chrome end-to-end checks; --shots writes .qa/shots/
└─ .qa/shots/            created by `python3 tests/smoke.py --shots` (not required to run the app)
```

### Routes

| Hash | Page |
| --- | --- |
| `#/lesson/<id>/<step>` | Lesson player. `<step>` is 1-based and clamped to the lesson’s range; bad or missing steps fall back to 1 and the hash is canonicalised with `history.replaceState`. `#/lesson/<id>` opens at step 1. |
| `#/playground/cpu` | CPU Playground. |
| `#/drill/intuition` | Machine Intuition Drill. |
| `#/` or no hash | Last visited lesson and step, else the first lesson. |
| anything else | In-shell “not found” page (sidebar intact, links back). Markup in the hash is shown as inert text. |

Changing step uses `history.replaceState` (no history spam); changing lesson scrolls to the top. The step strip’s current pill is marked `aria-current="step"`, and a polite live region announces “Step X of N: title”.

### The 15 lessons

| # | id | Title | Steps |
| --- | --- | --- | --- |
| 01 | `binary-numbers` | It’s All Bits | 6 |
| 02 | `encoding-data` | Everything Is Bytes | 6 |
| 03 | `logic-gates` | From Transistors to Adders | 6 |
| 04 | `cpu-cycle` | Fetch, Decode, Execute | 6 |
| 05 | `machine-code` | What Your Code Becomes | 6 |
| 06 | `cpu-caches` | Why Locality Rules | 6 |
| 07 | `memory-hierarchy` | The Latency Ladder | 6 |
| 08 | `ram-and-addresses` | Memory Is a Numbered Array | 6 |
| 09 | `disks-and-ssds` | Storage Never Sees One Byte | 6 |
| 10 | `filesystems` | What a File Really Is | 6 |
| 11 | `compiling-running` | From Source to Silicon | 6 |
| 12 | `processes-threads` | Processes, Threads, Switches | 6 |
| 13 | `kernel-syscalls` | The Kernel’s Door | 6 |
| 14 | `interrupts` | Who Actually Runs Your App | 6 |
| 15 | `putting-it-together` | One Keypress, End to End | 7 |

Modules: **01 Bits & numbers** (1–2), **02 Inside the CPU** (3–6), **03 Memory** (7–8), **04 Storage** (9–10), **05 Programs & the OS** (11–15). 91 steps, 150 views.

---

## How to add a lesson

All content lives in `js/lessons.js`; nothing else needs editing.

1. Add the lesson id to a module’s `lessons` array in `MODULES` (order there defines the course order), or add a new module object `{ id, index: '06', name: '…', lessons: [...] }`.
2. Append a lesson object to `LESSONS`.
3. Run `node tests/validate-data.mjs` — it checks every field, word count, view and link below.

### Lesson schema

```js
{
  id: 'cpu-caches',                 // kebab-case, unique, used in the URL
  title: 'Why Locality Rules',      // shown in the h1, sidebar, search
  subtitle: 'Registers are instant, RAM is far away…', // ≤ 130 chars
  minutes: 7,                       // 3–20
  level: 'Core',                    // 'Core' | 'Working knowledge'
  diagramLabel: 'Cache and locality diagrams', // prefix for the stage’s aria-label
  learn: ['…', '…', '…'],           // exactly 3 "You’ll learn" bullets
  steps: [ /* 5–7 steps, see below */ ],
  takeaways: ['…', '…', '…'],       // exactly 3 key takeaways (each names a trade-off)
  quiz: { q: '…', a: '…' },         // question + model answer, shown in <details>
}
```

### Step schema

```js
{
  title: 'One cache line, 64 bytes', // ≤ 56 chars; the step panel heading
  short: '64-byte lines',            // ≤ 20 chars, unique in the lesson; the step-strip label
  body: 'A cache never moves a single byte. It moves a whole **line**…', // 35–80 words
  takeaway: 'Line granularity makes sequential access cheap…',          // the "Trade-off" callout
  remember: '64 bytes = 16 ints = 8 doubles = 64 chars.',               // optional "Remember" callout
  views: [ /* 1–3 view objects, see below */ ],
}
```

- `body` is escaped first, then `` `code` `` becomes `<code>` and `**text**` becomes `<strong>`. No raw HTML.
- Each body needs at least one concrete number, `` `code` `` term or `**rule**`, and must stay between 35 and 80 words.
- Views are keyed by position and kind, so consecutive steps that keep the same kind at the same index are **diffed in place** — that is what makes a value change smoothly (ladder bars growing, CPU boxes lighting up, flows advancing).

### View objects (`js/views.js`)

Every view is `{ kind, ...props }`; all kinds accept an optional `note` (caption under the drawing). An unknown kind renders “Visualization unavailable.” and logs a console error — the validator rejects it first. Views that contain focusable controls (`bits` with `editable`, and `flow`) switch the stage from `role="img"` to `role="group"`.

| kind | Draws | Props |
| --- | --- | --- |
| `bits` | Row of bit cells with live DEC / HEX / (SIGNED) / BITS chips | `bits` (`'1011'`, 1–64 digits), `labels` (array or `false`), `place` (`false` hides place values), `signed`, `editable` (buttons that flip on click), `highlight` (bit indexes), `wrap`, `hint` |
| `circuit` | Gate diagrams; wires and tags light up when carrying 1 | `variant`: `switch {on}` · `gates {a,b}` · `xor {a,b}` · `half {a,b}` · `full {a,b,cin}` · `chain {hot:[bit indexes 0–63]}` |
| `cpu` | CPU floor plan: PC, IR, control unit, bus, register file, ALU, memory | `phase` (`idle`/`fetch`/`decode`/`execute`/`writeback`/`halted`), `phaseNote`, `active` (any of `pc ir cu bus regs alu mem`), `pc`, `ir`, `regs` (4 bytes), `z`, `cuText`, `busText`, `alu`, `aluSub`, `mem`, `memSub` |
| `code` | Mono listing with an optional active line | `lines` (≤ 140 chars each), `numbers` (line numbers), `active` (index or −1), `label`, `wrap` (wrap instead of scrolling) |
| `cells` | Labelled register / memory cells | `rows: [{ label, cells: [{ label, value, state }], note }]`, `state` = `on` · `updated` · `warn` · `bad` |
| `ladder` | Log-scale latency bars (0.1 ns → 1 s) with detail and optional human-scale chips | `rows: [{ name, value (ns), display, detail, human }]`, `highlight` (row names), `axis` |
| `timeline` | Lanes of bars with optional markers; pans inside its frame on phones | `total`, `lanes: [{ name, bars: [{ start, end, tone a–d, label, title }] }]`, `markers: [{ at, label }]`, `axis`, `legend`. `0 ≤ start < end ≤ total`. Keep bar labels ≤ 16 characters so they fit a ~500 px track. |
| `tree` | Indented rows (directory, inode, blocks …) with states | `nodes: [{ depth, kind: dir/file/entry/inode/block/note, label, meta, state: on/new/gone/stale/warn }]` |
| `disk` | Hard-disk platter (tracks × sectors with arm) **or** NAND blocks of pages | Platter: `tracks` (1–8), `sectors` (3–24), `hot: [{ track, sector, state: on/read/write/dim }]`, `legend`. Flash: `variant: 'nand'`, `blocks: [{ label, sub, pages: [{ label, state: valid/stale/erased/write/free/bad, text }] }]`, `legend` |
| `flow` | Numbered journey list; current step highlighted with its detail; optional link chip back to a lesson | `steps: [{ n, label, detail, lesson, lessonTitle, tag }]`, `active`. `lesson` must be a real lesson id; in Lesson 15 links must point at Lessons 3–14. |
| `costchips` | Grid of labelled numbers | `items: [{ label, value, tone: accent/good/warn/bad }]` |
| `annotation` | Cards with a coloured left border | `items: [{ label, text, tone: accent/good/warn/bad }]` |

---

## CPU Playground (`#/playground/cpu`)

A tiny 8-bit machine: **4 registers** (`R0`–`R3`, each 0–255), **one flag** (`Z`), **256 bytes of memory** (addresses 0–255), a **program counter** (`PC`) that counts instruction slots from 0, and 9 opcodes (11 syntax rows). The pure model is `js/cpu.js`; the page is `js/playground.js`.

### Instruction set (exactly as `ISA` in `js/cpu.js`)

| Syntax | Effect | Sets `Z`? |
| --- | --- | --- |
| `MOV Rd, imm` | `Rd ← imm` (load a constant) | yes |
| `LOAD Rd, [addr]` | `Rd ← mem[addr]` | yes |
| `LOAD Rd, [Rs]` | `Rd ← mem[Rs]` (indexed) | yes |
| `STORE [addr], Rs` | `mem[addr] ← Rs` | no |
| `STORE [Rs], Rd` | `mem[Rs] ← Rd` (indexed) | no |
| `ADD Rd, Rs` | `Rd ← (Rd + Rs) mod 256` | yes |
| `SUB Rd, Rs` | `Rd ← (Rd − Rs) mod 256` | yes |
| `MUL Rd, Rs` | `Rd ← (Rd × Rs) mod 256` | yes |
| `JMP target` | `PC ← target` | no |
| `JZ target` | if `Z = 1` then `PC ← target`, else `PC ← PC + 1` | no |
| `HALT` | stop the CPU | no |

### Semantics and limits

- **Registers and wrap-around:** every register holds an unsigned byte; `ADD`, `SUB` and `MUL` wrap modulo 256. `MOV R0, 255` then `ADD R0, R1` with `R1 = 1` leaves `R0 = 0` and sets `Z`.
- **Zero flag:** `Z` is set when the value written by `MOV`, `LOAD`, `ADD`, `SUB` or `MUL` is zero, and cleared otherwise. `STORE`, `JMP`, `JZ` and `HALT` never change it.
- **`MOV` vs `LOAD`:** in the playground, `MOV Rd, imm` is the load-immediate instruction and `LOAD` reads memory. (Lesson 5’s hand trace spells the immediate load `LOAD R1, 5`; its "Remember" line points this out.)
- **Memory:** exactly 256 bytes, addresses 0–255. Addresses are written in square brackets, either as a number (`[100]`, `[0x10]`) or as a register (`[R1]`). An indexed address is the register’s value, which is always 0–255 — so it cannot go out of bounds. Any literal address outside 0–255 is rejected at assembly.
- **PC and steps:** `PC` counts instruction slots, not bytes. One source line = one instruction = one step. If `PC` runs past the last instruction, the machine halts with a message.
- **Labels and comments:** `name:` defines a label (case-insensitive, unique, on its own line or before an instruction); `JMP`/`JZ` take a label name or a slot number. `;` starts a comment. Opcodes and register names are case-insensitive; numbers are decimal or `0x` hex.
- **Rejected cleanly at assembly (with line numbers, nothing runs):** unknown opcodes, registers outside `R0`–`R3`, immediates or addresses outside 0–255, missing square brackets, wrong operand counts, unknown labels, duplicate labels, jump targets outside the program, empty programs, and programs longer than **256 instructions**. Errors are listed under the editor and the editor is marked `aria-invalid`.
- **Step cap:** a run stops after **2,000** executed instructions with “Step limit reached — infinite loop?”. (An infinite loop like `loop: JMP loop` therefore ends cleanly; `createCPU(program, { maxSteps })` can lower the cap.)
- **Editing:** `Step` or `Run` on a dirty editor assembles and restarts from step 0 automatically; `Assemble` (or `Ctrl/⌘+Enter` in the editor) always reassembles and resets. If assembly fails, the previous machine state is left untouched. `Reset` restores the preset’s seed memory.
- **Run dynamics:** `Step` walks fetch → decode → execute with the phase banner and active parts highlighted. `Run` executes one cycle per tick (two at 2×) at 0.5× / 1× / 2×; `Pause` stops mid-way. After 60 ticks a long run sweeps 50 steps per tick so the 2,000-step cap arrives promptly. With `prefers-reduced-motion` the phase beats are instant.
- **Memory grid:** all 256 bytes as a 16 × 16 hex table (rows 00–F0, columns 0–F), zero bytes dimmed; bytes written by the latest cycle flash.

### Presets (and their reference results, asserted by the validator)

| Preset | Seed memory | Instructions | Steps to HALT | Final state |
| --- | --- | --- | --- | --- |
| Count to 10 | — | 9 | 44 | `R0 = 10`, `R1 = 1`, `R2 = 0`, `Z = 1`, `mem[0] = 10` |
| Double a number | `mem[0] = 7` | 4 | 4 | `R0 = 0`, `R1 = 14`, `Z = 0`, `mem[0] = 7`, `mem[1] = 14` |
| Copy a memory block | `mem[0..3] = 11, 22, 33, 44` | 10 | 27 | `mem[0..3]` copied to `mem[252..255]`; `R0 = 44`, `R1 = 4`, `R2 = 0` (wrapped, setting `Z = 1`), `R3 = 1` |

### Use the model from Node

```js
import { assemble, createCPU, stepCPU, runCPU, PRESETS, ISA } from './js/cpu.js';

const { ok, program, errors } = assemble('MOV R0, 2\nloop: ADD R0, R0\nHALT');
const cpu = createCPU(program, { mem: {} });   // optional: { mem: { 0: 7 } }, { maxSteps: 50 }
const result = runCPU(cpu);                     // { steps, halted, limitHit, logs, message }
// stepCPU(cpu) executes one fetch → decode → execute cycle and returns an event
// { ok, halted, limitHit, addr, text, op, pcBefore, pcAfter, regs, z, regChanges, memChanges, log, message }
```

**Events** — the event log prints one line per cycle: `#001 FETCH [0] MOV R0, 0 → DECODE → EXECUTE R0 = 0` (kept to the latest 160 lines in the page).

---

## Machine Intuition Drill (`#/drill/intuition`)

Eight scenario questions, one at a time, with Previous/Next and a progress bar. Each question has 4 options; picking one locks the options, labels every option (Best / Acceptable / Weak), explains your pick, and shows the model answer. Scoring: **best = 1 point, acceptable = ½ point, weak = 0**. The end screen shows the score out of 8, a per-topic review and the best score in this browser (kept in `cf:progress:v1.drillBest`, half-point steps). "Try again" restarts cleanly. Topics: binary (`1011`), float equality (`0.1 + 0.2`), cache loop order, latency ordering, one-byte reads, SSD overwrite, thread sharing, JIT compilation. The question bank is exported as `DRILL_QUESTIONS` from `js/drill.js` and checked by the validator.

---

## Tests

```bash
node tests/validate-data.mjs         # content schema, view shapes, search index, drill bank, CPU-model tests
node tests/contrast.mjs              # WCAG contrast sweep over tokens + real text/background pairs (both themes)
python3 tests/smoke.py               # end-to-end checks in headless Chrome over CDP
python3 tests/smoke.py --shots       # same, plus 19 screenshots into .qa/shots/
npm test                             # validate + contrast + smoke (package.json scripts: validate, contrast, smoke, shots, test)
```

- **`validate-data.mjs`** (Node 18+, no dependencies; `--quiet` for summary only). Checks the 15 lessons / 5 modules / 91 steps / step counts 6 and 7, required fields, title/subtitle/learn/takeaways/quiz, per-step word counts (35–80), short labels, view schemas for all 12 kinds (and that every kind is used), Lesson 15 links back to Lessons 3–14, search index size (108 items) and queries (`locality`, `syscall`, apostrophes, markup-like input), the drill bank (8 scenarios, one best each, an acceptable option present), and the **CPU model**: the three presets assemble and run to HALT matching their reference states (step by step and via `runCPU`), the infinite loop stops at the 2,000-step cap with the limit message, 20 kinds of invalid program are rejected cleanly with correct line numbers, the 256-instruction program cap, memory bounds and seeding, indexed addressing, wrap-around arithmetic, the Z flag and `JZ`, labels/comments/hex/case, the event shape, and running past the last instruction.
- **`contrast.mjs`** (Node 18+; `--verbose` to list every pair). Parses the tokens straight out of `styles.css`, checks parity between the two themes, composites the translucent tints over the surface they sit on, and requires ≥ 4.5:1 for text and ≥ 3:1 for focus rings. `--ink-3` is decorative-only and reported as exempt.
- **`smoke.py`** (Python 3.9+, the `websockets` package, and a Chrome/Chromium binary — default path is a Playwright headless shell; override with `CHROME_BIN`). It starts its own static server and headless Chrome on free ports with a temporary profile, and cleans both up in `finally`. Nothing is fetched from the network. It checks: zero console errors across the whole run; the shell (topbar, drawer, sidebar hierarchy and counts, landmark/roles); every lesson and every step (panel, pill, live region, view kinds, view sizes, ARIA role, Back/Next/Finish, hash sync); editable bits; flow links; autoplay; fullscreen (real or faux); reduced motion; skip link; deep links, clamping and not-found (with markup-injection safety); Mark complete persists across reload; last lesson/step resume; theme toggle, crossfade class, persistence, saved-pref-vs-OS precedence; reset progress; search (Ctrl+K, `/`, grouping, highlighting, keyboard selection, focus trap, focus return, backdrop close, XSS-safety); the playground (initial state, Step phases, Run/Pause/HALT on Count to 10, the other two presets, Reset and seed memory, mid-run screenshot, invalid programs with line numbers, dirty-editor assemble, Ctrl+Enter, hex/labels, the 2,000-step cap message, keyboard Enter on Step); the drill (all 8 scenarios, verdict classes, locking, Previous state, end screen 5.5/8, persistence, perfect run 8/8, Try again); and 390 × 844 mobile (no horizontal overflow on any of the 91 steps, drawer open/Esc/navigate, playground memory grid, drill). `--shots` writes the screenshots listed below at device scale 1.

### Screenshots written by `--shots` (`.qa/shots/`)

`01-bits.png` (L1 step 3) · `02-logic-gates.png` (L3 step 5) · `03-cpu-cycle.png` (L4 step 4) · `04-machine-code.png` (L5 step 4) · `05-caches.png` (L6 step 6) · `06-latency-ladder.png` (L7 step 5) · `07-filesystems.png` (L10 step 5) · `08-processes.png` (L12 step 2) · `09-capstone.png` (L15 step 6) · `10-playground.png` (mid-run, machine card) · `11-drill.png` (scenario 3 feedback) · `12-desktop-dark.png` (dark theme, L6 step 5) · `13-mobile.png` (390 × 844, editable bits) · `lesson-encoding-data.png` · `lesson-ram-and-addresses.png` · `lesson-disks-and-ssds.png` · `lesson-compiling-running.png` · `lesson-kernel-syscalls.png` · `lesson-interrupts.png`.

---

## Design notes

- **Tokens:** one accent (blue `#2563eb` light / `#7aa2ff` dark), hairlines, 10 px cards, 8 px controls, mono for eyebrows/labels/chips/code, Lato-first sans stack for everything else. Light and dark token blocks define the same keys (`tests/contrast.mjs` enforces parity).
- **Type hierarchy:** sidebar module headings are mono 12 px / 700 uppercase with a hairline divider; lesson rows are 13.5 px / 500 in ink-2 and the active row gets a 2 px accent bar plus tint.
- **Stage:** each step’s views render inside `#stageViews`; `views.js` diffs the virtual DOM in place so unchanged nodes keep their CSS transitions. With `prefers-reduced-motion: reduce`, all animation durations collapse to ~0 and the playground skips the fetch/decode beats.
- **Focus:** `:focus-visible` outlines in both themes; the skip link targets `#main`; icon buttons have `aria-label`s; the theme toggle exposes `aria-label`, `title` and `aria-pressed`.
- **Responsive:** sidebar becomes an off-canvas drawer below 1024 px; the player is one column below 1280 px; the playground stacks below 1100 px; the CPU floor plan becomes a 2-column grid on phones; timelines keep a readable track width and pan horizontally inside their card on phones. No horizontal page overflow at 390 px.

---

## Originality and accuracy

All wording, questions, explanations, diagrams and code in this folder were written for this course; technical facts are common knowledge and stated in the author’s own words. Nothing is copied from another course, book or site. No third-party code, fonts, images or trackers are bundled — the UI uses system fonts (Lato if installed) and inline SVG.

Numerical values are typical, illustrative figures for a present-day laptop (latencies, cache sizes, throughput, prices, cycle counts); where a figure is meant as an approximation it is hedged in the text (“about”, “roughly”, “illustrative”, “typical”), and the lesson copy says so. The CPU model is a deliberately small teaching machine, not a real architecture: its behaviour is defined precisely by `js/cpu.js` and the table above.
