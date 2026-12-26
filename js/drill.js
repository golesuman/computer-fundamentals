// js/drill.js — Machine Intuition Drill: 8 scenario questions, one at a time.
// The question bank is pure data (exported so tests/validate-data.mjs can check it).
// Best pick = 1 point, acceptable = ½ point, weak = 0. The best total is kept by app.js.

export const DRILL_QUESTIONS = [
  {
    id: 'binary-1011',
    topic: 'Binary',
    title: 'What is `1011` in decimal?',
    options: [
      { label: '11', verdict: 'best', note: '8 + 0 + 2 + 1 = 11. The four place values are 8, 4, 2 and 1.' },
      { label: '13', verdict: 'weak', note: '13 is `1101` (8 + 4 + 1). The fours bit is 0 here, so 13 is too big.' },
      { label: '15', verdict: 'weak', note: '15 is `1111` — all four bits on. Here bit 2 (the fours place) is off.' },
      { label: '9', verdict: 'weak', note: '9 is `1001` (8 + 1). The 2s bit is on in `1011`.' },
    ],
    why: '`1011` = 1×8 + 0×4 + 1×2 + 1×1 = **11**. Four bits span 0 to 15, and the leftmost bit is the eights place, not the tens place.',
  },
  {
    id: 'float-equality',
    topic: 'Floating point',
    title: 'In JavaScript, C, Java and Python, what does `0.1 + 0.2 === 0.3` evaluate to, and why?',
    options: [
      { label: '`false` — 0.1 and 0.2 are each rounded to the nearest binary float, and the rounded sum lands one step above 0.3', verdict: 'best', note: 'Exactly. The sum is 0.30000000000000004, while the double nearest 0.3 is 0.29999999999999999.' },
      { label: '`false` — floating-point numbers are approximations, so comparing decimals with `===` is never reliable', verdict: 'ok', note: 'Right verdict, shallow reason. The useful detail: the error is exactly one representable step (about 5.5 × 10^-17) and comes from rounding before and after the addition.' },
      { label: '`true` — both sides are rounded to the same value before they are compared', verdict: 'weak', note: 'Comparison does no rounding; it compares the two stored bit patterns, and they differ in the last bit.' },
      { label: '`false` — JavaScript has a decimal arithmetic bug that typed languages like C and Java do not have', verdict: 'weak', note: 'All of them use IEEE 754 binary64 for `double`, and all of them return `false` for this expression.' },
    ],
    why: '**false.** 0.1 and 0.2 have no exact finite binary form, so each is stored as the nearest double; the addition is rounded once more. The result is 0.30000000000000004 while the double nearest 0.3 is 0.29999999999999999. Compare within a tolerance (`Math.abs(a - b) < 1e-9`) or work in integer cents.',
  },
  {
    id: 'cache-loop-order',
    topic: 'Caches',
    title: 'Both functions sum the same 1024 × 1024 `int` matrix (4 MB) and do the same 1,048,576 additions. A walks row by row; B walks column by column. Which is faster, and why?',
    options: [
      { label: 'A — each 64-byte cache line delivers 16 useful ints, while B strides 4 KB and uses only 4 bytes of every line it fetches', verdict: 'best', note: 'Exactly. A fetches roughly 65,536 lines once each; B fetches on the order of a million.' },
      { label: 'A — it reads memory in increasing address order, so the hardware prefetcher can stream data ahead', verdict: 'ok', note: 'Also true, but it is only part of the story. The bigger factor is line utilisation: 16 ints per line versus 1, so B fetches about 16× as many lines.' },
      { label: 'B — column-major order matches how a matrix is stored mathematically, so it has better locality', verdict: 'weak', note: 'C, Java, JavaScript and Python store matrices row by row. B jumps one whole row (4 KB) per step, the worst case for a 64-byte line.' },
      { label: 'About the same — both touch the same 1,048,576 ints, and a cache only cares about total bytes', verdict: 'weak', note: 'A cache moves whole 64-byte lines and can hold only so many. B wastes 60 of every 64 bytes it fetches and evicts lines before coming back to them.' },
    ],
    why: '**A is roughly 10× faster.** Row by row, each 64-byte line supplies 16 ints before the next line is needed. Column by column, consecutive reads are 4 KB apart: every read pulls a new line, uses 4 bytes, and evicts another. Same arithmetic, about 16× more lines fetched.',
  },
  {
    id: 'latency-order',
    topic: 'Latency',
    title: 'Order these four from fastest to slowest for one typical access: register, RAM, SSD, HDD.',
    options: [
      { label: 'register → RAM → SSD → HDD', verdict: 'best', note: 'Yes: about 0.3 ns, 100 ns, 100 µs and 10 ms.' },
      { label: 'RAM → register → SSD → HDD', verdict: 'weak', note: 'RAM is quick, but a register read is about 300× faster than a RAM access.' },
      { label: 'register → SSD → RAM → HDD', verdict: 'weak', note: 'An SSD read (~100 µs) is about 1,000 RAM accesses (~100 ns each). RAM sits between the register and the SSD.' },
      { label: 'register → RAM → HDD → SSD', verdict: 'weak', note: 'A hard disk needs a seek and a rotation (~10 ms); an SSD has no moving parts (~100 µs), so the SSD is faster.' },
    ],
    why: '**register → RAM → SSD → HDD**, roughly 0.3 ns → 100 ns → 100 µs → 10 ms. Each rung is hundreds to a thousand times slower than the one above, which is why the memory hierarchy exists.',
  },
  {
    id: 'one-byte-reads',
    topic: 'Syscalls',
    title: 'A scanner reads a 10 MB file with raw `read(fd, &c, 1)` — one byte per call. What is the strongest reason to switch to 64 KB buffers?',
    options: [
      { label: 'Each raw read is a syscall — a mode switch, argument checks and a copy — so 64 KB buffers replace about 10 million crossings with ~160 and let the kernel and disk do large sequential reads', verdict: 'best', note: 'Exactly: 10,485,760 syscalls become about 160. Fewer crossings and better device-level batching.' },
      { label: 'One syscall per byte is slow mainly because each call has overhead, so fewer and larger reads cut the per-call cost', verdict: 'ok', note: 'True as far as it goes, but it misses the scale and the second win. The crossing count drops from ten million to a hundred and sixty, and each read becomes large enough for the file system and device to batch.' },
      { label: 'One-byte reads are illegal; the kernel rejects buffers smaller than a page', verdict: 'weak', note: '`read(fd, &c, 1)` is perfectly legal and returns 1. It is just extremely inefficient.' },
      { label: 'Buffering compresses the bytes, so a buffer makes the file smaller to read', verdict: 'weak', note: 'Buffers do not compress anything. They batch: one syscall fills the buffer, and the loop then reads from user-space memory at no kernel cost.' },
    ],
    why: '**Each unbuffered `read` is a full syscall: a mode switch, argument checks and a copy between kernel and user memory. A 10 MB file read in 64 KB buffers takes about 160 syscalls instead of 10,485,760, and every read is big enough for the file system and device to do efficient sequential I/O.**',
  },
  {
    id: 'ssd-overwrite',
    topic: 'SSDs',
    title: 'Why does an SSD controller not simply overwrite a 4 KB page in place when you rewrite it?',
    options: [
      { label: 'Flash must be erased before it can be rewritten, and erase works on a whole block of hundreds of pages — so the controller writes a fresh page, marks the old one stale, and erases the block later', verdict: 'best', note: 'Exactly: page write, stale mark, then copy the live pages out and erase the whole block — which is where write amplification comes from.' },
      { label: 'It could, but the file system forbids in-place writes so that deleted files cannot be recovered', verdict: 'weak', note: 'The limit lives in flash physics and the controller’s flash translation layer, not in a file-system policy.' },
      { label: 'In-place writes work, but each cell can only be erased a few times, so the controller saves erase cycles', verdict: 'weak', note: 'Endurance is real (roughly 1,000–3,000 erase cycles for TLC) but it is not why an in-place overwrite is impossible: the erase unit is a whole block.' },
      { label: 'Because 4 KB is smaller than the smallest write; SSDs can only write one byte at a time', verdict: 'weak', note: 'Backwards: an SSD writes a whole page (4–16 KB), far larger than a byte. Rewriting a page in place is blocked because its block is the erase unit.' },
    ],
    why: '**NAND flash reads and writes in pages (4–16 KB) but erases in blocks (hundreds of pages, a few MB), and a programmed cell must be erased before it is written again. So the controller writes the new version into a fresh page, marks the old one stale, and later copies the remaining live pages out, erases the block and marks it free. That copying is write amplification; wear levelling spreads it across the drive.**',
  },
  {
    id: 'thread-sharing',
    topic: 'Threads',
    title: 'Two threads run inside the same process. Which of these do they share?',
    options: [
      { label: 'The address space — code, heap, globals and open files — while each thread keeps its own stack, registers and program counter', verdict: 'best', note: 'Exactly. Sharing is why a thread switch is cheap and why a race on `counter++` is possible.' },
      { label: 'Everything, including their stacks and registers', verdict: 'weak', note: 'If they shared a stack and registers, there would be nothing to save on a switch and two threads could not run at all. Each thread has its own stack, registers and PC.' },
      { label: 'Nothing except the process id; each thread has its own address space', verdict: 'weak', note: 'That describes separate processes. Threads are defined by sharing one address space.' },
      { label: 'Only the open files; the heap and globals are copied per thread so they cannot race', verdict: 'weak', note: 'Globals and the heap are shared deliberately — that is what makes threads fast and races possible. Per-thread copies would be processes, not threads.' },
    ],
    why: '**Threads share the process’s address space (code, heap, globals, open files); each thread has its own stack, registers and program counter. Shared memory means no kernel copies on hand-off and a cheaper switch, but any value written by two threads needs a lock or an atomic operation.**',
  },
  {
    id: 'what-jit-does',
    topic: 'JIT compilation',
    title: 'What does a just-in-time compiler do in a JavaScript engine?',
    options: [
      { label: 'It starts by interpreting (or running simple code), counts how often functions run, compiles hot ones to optimised machine code for the current CPU and observed types, and deoptimises if those assumptions break', verdict: 'best', note: 'Exactly: profile, compile what is hot, guard the assumptions, and bail out when a guard fails.' },
      { label: 'It translates the whole program to machine code before the first line runs, exactly like a C compiler', verdict: 'weak', note: 'That is ahead-of-time compilation. A JIT compiles while the program runs, because it needs to know which functions are hot and which types actually arrive.' },
      { label: 'It compiles every function on its first call and never changes it afterwards', verdict: 'weak', note: 'Some engines run a quick baseline compiler first, but no optimising JIT stops there: it profiles hot code and must be able to deoptimise. “Never changes” is the opposite of a JIT.' },
      { label: 'It runs the same bytecode as the interpreter and only caches the results of pure functions', verdict: 'weak', note: 'Caching pure results is memoisation. A JIT emits native machine code — “just in time” means it compiles the code just before it runs.' },
    ],
    why: '**A JIT starts by interpreting and profiling. When a function crosses a hot threshold it compiles it to optimised machine code for the current CPU using the types seen so far, with guards. If a later call breaks an assumption it deoptimises back to the interpreter and may recompile. That is why warm loops approach native speed and why benchmarks must warm up.**',
  },
];

const VERDICT = {
  best: { label: 'Best', tone: 'tone-good', mark: '✓', points: 1, say: 'Best pick — one point.' },
  ok: { label: 'Acceptable', tone: 'tone-warn', mark: '½', points: 0.5, say: 'Acceptable — half a point. There is a sharper answer.' },
  weak: { label: 'Weak', tone: 'tone-bad', mark: '✗', points: 0, say: 'Weak — no point. This misses the mechanism.' },
};

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function fmt(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function plain(text) {
  return String(text ?? '').replace(/\*\*/g, '').replace(/`/g, '');
}

function scoreText(n) {
  const v = Math.round(Number(n) * 2) / 2;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export function mountDrill(root, api = {}) {
  const total = DRILL_QUESTIONS.length;
  const answers = new Array(total).fill(null);
  let idx = 0;
  let best = Math.max(0, Math.min(total, Math.round((Number(api.getBest && api.getBest()) || 0) * 2) / 2));

  root.innerHTML = `
    <header class="page-top">
      <p class="eyebrow">Practice · Machine intuition</p>
      <h1 class="page-title" id="drillPageTitle" tabindex="-1">Machine Intuition Drill</h1>
      <p class="page-sub">Eight quick scenarios on the ideas that show up everywhere: binary, floats, cache loops, latency, syscalls, SSDs, threads and JIT. Pick what you think is true, then compare your reasoning with the model answer. Best pick = 1 point, acceptable = ½, weak = 0.</p>
      <ul class="meta-chips" aria-label="Drill facts">
        <li class="meta-chip"><span>${total} scenarios</span></li>
        <li class="meta-chip"><span>~5 min</span></li>
        <li class="meta-chip" id="drillBestChip"></li>
      </ul>
    </header>
    <div id="drillBody" class="drill-wrap"></div>`;

  const body = root.querySelector('#drillBody');
  const bestChip = root.querySelector('#drillBestChip');

  function paintBest() {
    bestChip.textContent = `Best: ${scoreText(best)} / ${total}`;
  }

  function score() {
    return answers.reduce((sum, a) => sum + (a ? VERDICT[a.verdict].points : 0), 0);
  }

  function announce(msg) {
    if (api.announce) { try { api.announce(msg); } catch { /* ignore */ } }
  }

  function renderScenario() {
    const s = DRILL_QUESTIONS[idx];
    const ans = answers[idx];
    const answered = !!ans;
    const doneCount = answers.filter(Boolean).length;
    const pct = Math.round((doneCount / total) * 100);
    const chosen = answered ? s.options[ans.choice] : null;
    const bestIndex = s.options.findIndex((o) => o.verdict === 'best');
    const bestOpt = s.options[bestIndex];

    body.innerHTML = `
      <section class="drill-card" aria-labelledby="drillTitle">
        <div class="drill-top">
          <p class="eyebrow" id="drillCount">Scenario ${idx + 1} of ${total}</p>
          <span class="drill-count">Topic: ${esc(s.topic)}</span>
        </div>
        <div class="drill-progress" role="progressbar" aria-label="Drill progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${doneCount}"><span style="width:${Math.max(4, pct)}%"></span></div>
        <p class="eyebrow drill-topic">${esc(s.topic)}</p>
        <h2 class="drill-title" id="drillTitle" tabindex="-1">${fmt(s.title)}</h2>
        <div class="options" role="group" aria-labelledby="drillTitle">
          ${s.options.map((o, i) => {
            const letter = String.fromCharCode(65 + i);
            const v = VERDICT[o.verdict];
            if (!answered) {
              return `<button type="button" class="opt" data-opt="${i}"><span class="opt-letter" aria-hidden="true">${letter}</span><span class="opt-label">${fmt(o.label)}</span><span class="opt-verdict"></span></button>`;
            }
            const cls = ['opt', 'is-answered', 'is-locked', i === ans.choice ? 'is-chosen' : 'is-not-chosen', 'v-' + o.verdict].join(' ');
            return `<button type="button" class="${cls}" data-opt="${i}" aria-disabled="true" aria-label="${letter}: ${esc(plain(o.label))} — ${esc(v.label)}${i === ans.choice ? ' (your pick)' : ''}"><span class="opt-letter" aria-hidden="true">${letter}</span><span class="opt-label">${fmt(o.label)}</span><span class="opt-verdict ${v.tone}">${esc(v.label)}</span></button>`;
          }).join('')}
        </div>
        <div id="drillFeedback" aria-live="polite">
          ${answered ? `
          <div class="feedback">
            <p class="verdict-line"><span class="verdict-pill ${VERDICT[chosen.verdict].tone}">Your pick: ${esc(VERDICT[chosen.verdict].label)}</span><span>${esc(VERDICT[chosen.verdict].say)}</span></p>
            <p class="verdict-note">${fmt(chosen.note)}</p>
            ${chosen.verdict !== 'best' ? `<p class="verdict-note"><strong>Best answer — ${esc(plain(bestOpt.label))}:</strong> ${fmt(bestOpt.note)}</p>` : ''}
            <p class="why"><b>Model answer</b>${fmt(s.why)}</p>
          </div>` : ''}
        </div>
        <div class="drill-actions">
          <button type="button" class="btn btn-ghost" id="drillPrev" ${idx === 0 ? 'disabled' : ''}><span aria-hidden="true">←</span> Previous</button>
          <span class="spacer"></span>
          <button type="button" class="btn btn-primary" id="drillNext" ${answered ? '' : 'disabled'}>${idx === total - 1 ? 'See result <span aria-hidden="true">→</span>' : 'Next scenario <span aria-hidden="true">→</span>'}</button>
        </div>
      </section>`;

    body.querySelectorAll('.opt[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (answers[idx]) return;
        const choice = Number(btn.dataset.opt);
        const opt = s.options[choice];
        answers[idx] = { choice, verdict: opt.verdict };
        renderScenario();
        const next = body.querySelector('#drillNext');
        const fb = body.querySelector('.feedback');
        if (fb && fb.scrollIntoView) { try { fb.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }); } catch { /* ignore */ } }
        if (next) { try { next.focus({ preventScroll: true }); } catch { /* ignore */ } }
        announce(`${VERDICT[opt.verdict].label}. ${VERDICT[opt.verdict].say}`);
      });
    });
    const prev = body.querySelector('#drillPrev');
    if (prev) prev.addEventListener('click', () => {
      if (idx > 0) {
        idx -= 1;
        renderScenario();
        focusTitle();
        window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
    });
    const next = body.querySelector('#drillNext');
    if (next) next.addEventListener('click', () => {
      if (!answers[idx]) return;
      if (idx === total - 1) { finish(); return; }
      idx += 1;
      renderScenario();
      focusTitle();
      window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      announce(`Scenario ${idx + 1} of ${total}: ${DRILL_QUESTIONS[idx].topic}`);
    });
    paintBest();
  }

  function focusTitle() {
    const title = body.querySelector('#drillTitle');
    if (title) { try { title.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }

  function headline(s) {
    if (s >= 7.5) return 'Your intuition matches the machine.';
    if (s >= 5.5) return 'Solid instincts — a couple of close calls.';
    if (s >= 3.5) return 'The mechanisms are starting to click.';
    return 'Worth another pass through Modules 01 and 02.';
  }

  function finish() {
    const s = score();
    best = Math.max(best, s);
    if (api.setBest) {
      try { best = Math.max(best, Number(api.setBest(s)) || 0); } catch (err) { console.error(err); }
    }
    renderEnd(s);
    paintBest();
    announce(`Drill complete. Score ${scoreText(s)} out of ${total}.`);
  }

  function renderEnd(s) {
    const bestPicks = answers.filter((a) => a && a.verdict === 'best').length;
    const okPicks = answers.filter((a) => a && a.verdict === 'ok').length;
    const weakPicks = answers.filter((a) => a && a.verdict === 'weak').length;
    body.innerHTML = `
      <section class="drill-card drill-end" aria-labelledby="drillEndTitle">
        <p class="eyebrow">Drill complete</p>
        <p class="drill-score" aria-label="Score: ${scoreText(s)} out of ${total}">${scoreText(s)}<small> / ${total}</small></p>
        <h2 id="drillEndTitle" tabindex="-1">${esc(headline(s))}</h2>
        <p class="drill-summary">${bestPicks} best pick${bestPicks === 1 ? '' : 's'}, ${okPicks} acceptable, ${weakPicks} weak. The review below shows the verdict for each scenario${s < total ? ' — and where a sharper answer existed' : ''}.</p>
        <p class="drill-best-line">Best score in this browser: <strong>${scoreText(best)} / ${total}</strong></p>
        <ul class="drill-review" aria-label="Scenario review">
          ${DRILL_QUESTIONS.map((sc, i) => {
            const a = answers[i];
            const v = a ? VERDICT[a.verdict] : { label: 'No answer', tone: 'tone-neutral', mark: '–' };
            return `<li><span class="rv-mark ${v.tone}" aria-hidden="true">${v.mark}</span><span><strong>${esc(sc.topic)}</strong> — ${esc(v.label)}</span></li>`;
          }).join('')}
        </ul>
        <div class="drill-end-actions">
          <button type="button" class="btn btn-primary" id="drillAgain">Try again</button>
          <button type="button" class="btn btn-soft" id="drillReview">Review answers</button>
          <a class="btn btn-soft" href="#/playground/cpu">Open the CPU Playground</a>
        </div>
      </section>`;

    const again = body.querySelector('#drillAgain');
    if (again) again.addEventListener('click', () => {
      answers.fill(null);
      idx = 0;
      renderScenario();
      window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      const first = body.querySelector('.opt');
      if (first) { try { first.focus({ preventScroll: true }); } catch { /* ignore */ } }
      announce(`Scenario 1 of ${total}`);
    });
    const review = body.querySelector('#drillReview');
    if (review) review.addEventListener('click', () => {
      idx = 0;
      renderScenario();
      focusTitle();
      window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    });
    const title = body.querySelector('#drillEndTitle');
    if (title) { try { title.focus({ preventScroll: true }); } catch { /* ignore */ } }
  }

  renderScenario();

  return function cleanup() { /* no timers or global listeners to tear down */ };
}
