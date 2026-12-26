#!/usr/bin/env python3
"""End-to-end smoke test for Computer Fundamentals.

Drives the real page in headless Chrome over CDP (no Playwright): loads the shell,
walks every lesson and every step, toggles the interactive bits, checks persistence,
theme, search (including markup-injection safety), the CPU playground (assemble, step,
run to HALT, presets, invalid programs, infinite-loop cap), the machine intuition drill,
and the mobile layout. With --shots it also writes the QA screenshots into .qa/shots/.

Usage:
    python3 tests/smoke.py            # checks only; exit 0 only if every check passes
    python3 tests/smoke.py --shots    # checks + screenshots

Needs Python 3.9+, the `websockets` package, and a Chrome/Chromium binary
(override with CHROME_BIN). Nothing is installed or fetched from the network.
"""
import argparse
import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
from pathlib import Path

try:
    from websockets.sync.client import connect
except Exception as exc:  # pragma: no cover - environment problem, reported plainly
    print(f"FAIL  cannot import websockets.sync.client: {exc}")
    sys.exit(2)

ROOT = Path(__file__).resolve().parent.parent
SHOTS_DIR = ROOT / ".qa" / "shots"
DEFAULT_CHROME = "/home/suman/.cache/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell"
CHROME_BIN = os.environ.get("CHROME_BIN") or DEFAULT_CHROME
EXPECTED_IDS = ["binary-numbers", "encoding-data", "logic-gates", "cpu-cycle", "machine-code", "cpu-caches",
                "memory-hierarchy", "ram-and-addresses", "disks-and-ssds", "filesystems",
                "compiling-running", "processes-threads", "kernel-syscalls", "interrupts", "putting-it-together"]
ALL_VIEW_KINDS = {"bits", "circuit", "cpu", "code", "cells", "ladder", "timeline", "tree", "disk", "flow", "costchips", "annotation"}
LIMIT_MESSAGE = "Step limit reached — infinite loop?"

# ---------------------------------------------------------------------------
# assertions


class Checks:
    def __init__(self):
        self.rows = []
        self.phase_failures = 0

    def check(self, name, cond, detail=""):
        ok = bool(cond)
        self.rows.append((name, ok, detail))
        line = ("PASS  " if ok else "FAIL  ") + name
        if not ok and detail != "":
            text = detail if isinstance(detail, str) else json.dumps(detail, ensure_ascii=False, default=str)
            line += "\n        " + text[:700]
        print(line, flush=True)
        return ok

    def phase(self, name, fn):
        """Run a phase; an exception becomes a failed check instead of aborting the run."""
        print(f"\n-- {name} --", flush=True)
        try:
            fn()
        except Exception as exc:  # noqa: BLE001 - report and keep going
            self.phase_failures += 1
            tb = traceback.format_exc(limit=4).strip().splitlines()[-1]
            self.check(f"{name}: phase completed without errors", False, f"{type(exc).__name__}: {exc} ({tb})")

    def summary(self):
        failed = [r for r in self.rows if not r[1]]
        passed = len(self.rows) - len(failed)
        print("\n== Summary ==")
        print(f"checks passed: {passed} · failed: {len(failed)} · phase errors: {self.phase_failures}")
        if failed:
            print("FAILURES:")
            for i, (name, _, detail) in enumerate(failed, 1):
                text = detail if isinstance(detail, str) else json.dumps(detail, ensure_ascii=False, default=str)
                print(f"{i}. {name}\n   {text[:500]}")
        print("RESULT: " + ("PASS" if not failed and self.phase_failures == 0 else "FAIL"))
        return not failed and self.phase_failures == 0


# ---------------------------------------------------------------------------
# tiny CDP client


class CDP:
    def __init__(self, ws_url):
        self.ws = connect(ws_url, max_size=None, open_timeout=15)
        self.next_id = 0
        self.events = []
        self.errors = []
        self.all_errors = []

    # -- message handling
    def _record(self, msg):
        method = msg.get("method")
        params = msg.get("params", {})
        if method == "Runtime.consoleAPICalled" and params.get("type") in ("error", "assert"):
            text = " ".join(str(a.get("value", a.get("description", ""))) for a in params.get("args", []))
            self._error(f"console.error: {text}")
        elif method == "Runtime.exceptionThrown":
            d = params.get("exceptionDetails", {})
            text = str(d.get("text", "")) + " " + str((d.get("exception") or {}).get("description", ""))
            self._error(f"exception: {text.strip()}")
        elif method == "Log.entryAdded" and params.get("entry", {}).get("level") == "error":
            e = params["entry"]
            self._error(f"log.error [{e.get('source')}]: {e.get('text')} {e.get('url', '')}".strip())
        else:
            self.events.append(msg)

    def _error(self, text):
        self.errors.append(text)
        self.all_errors.append(text)

    def take_errors(self):
        errs, self.errors = self.errors, []
        return errs

    def _read(self, timeout):
        raw = self.ws.recv(timeout=max(0.01, timeout))
        return json.loads(raw)

    def send(self, method, params=None):
        self.next_id += 1
        self.ws.send(json.dumps({"id": self.next_id, "method": method, "params": params or {}}))
        return self.next_id

    def cmd(self, method, params=None, timeout=25):
        mid = self.send(method, params)
        deadline = time.time() + timeout
        while True:
            remaining = deadline - time.time()
            if remaining <= 0:
                raise TimeoutError(f"CDP timeout waiting for {method}")
            msg = self._read(remaining)
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
            if "method" in msg:
                self._record(msg)

    def wait_event(self, name, timeout=20):
        for i, ev in enumerate(self.events):
            if ev.get("method") == name:
                return self.events.pop(i)
        deadline = time.time() + timeout
        while True:
            remaining = deadline - time.time()
            if remaining <= 0:
                raise TimeoutError(f"CDP timeout waiting for event {name}")
            msg = self._read(remaining)
            if msg.get("method") == name:
                return msg
            if "method" in msg:
                self._record(msg)

    def drain(self, seconds=0.12):
        """Read whatever is already queued (picks up late console events)."""
        end = time.time() + seconds
        while True:
            remaining = end - time.time()
            if remaining <= 0:
                break
            try:
                msg = self._read(min(remaining, 0.05))
            except TimeoutError:
                continue
            if "id" in msg:
                continue
            if "method" in msg:
                self._record(msg)

    # -- convenience
    def evaluate(self, expr, await_promise=False, timeout=25):
        r = self.cmd("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": await_promise, "userGesture": True}, timeout=timeout)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            desc = (d.get("exception") or {}).get("description", "")
            raise RuntimeError(f"JS exception: {d.get('text')} {desc}".strip())
        return r.get("result", {}).get("value")

    def wait_for(self, expr, timeout=8.0, interval=0.05):
        end = time.time() + timeout
        while True:
            if self.evaluate(expr):
                return True
            if time.time() >= end:
                return False
            time.sleep(interval)

    def key(self, key, code, vk, modifiers=0):
        for kind in ("rawKeyDown", "keyUp"):
            self.cmd("Input.dispatchKeyEvent", {"type": kind, "key": key, "code": code, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk, "modifiers": modifiers})

    def type_text(self, text):
        self.cmd("Input.insertText", {"text": text})

    def goto(self, url):
        self.events = [ev for ev in self.events if ev.get("method") != "Page.loadEventFired"]
        self.cmd("Page.navigate", {"url": url})
        self.wait_event("Page.loadEventFired", timeout=25)
        time.sleep(0.15)

    def reload(self):
        self.events = [ev for ev in self.events if ev.get("method") != "Page.loadEventFired"]
        self.cmd("Page.reload", {"ignoreCache": True})
        self.wait_event("Page.loadEventFired", timeout=25)
        time.sleep(0.15)

    def metrics(self, width, height, mobile=False):
        self.cmd("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": bool(mobile)})
        time.sleep(0.15)

    def screenshot(self, name, shots):
        if not shots:
            return
        r = self.cmd("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
        SHOTS_DIR.mkdir(parents=True, exist_ok=True)
        (SHOTS_DIR / name).write_bytes(base64.b64decode(r["data"]))

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# page-side helpers

JS_STEP_INFO = r"""
(() => {
  const q = (s) => document.querySelector(s);
  const pills = [...document.querySelectorAll('.step-pill')];
  const slots = [...document.querySelectorAll('#stageViews .view-slot')];
  const views = slots.map((s) => s.firstElementChild).filter(Boolean);
  return {
    eyebrow: q('#stepEyebrow') ? q('#stepEyebrow').textContent : '',
    title: q('#stepTitle') ? q('#stepTitle').textContent : '',
    currentPill: q('.step-pill.is-current .pill-num') ? q('.step-pill.is-current .pill-num').textContent : '',
    pillAria: document.querySelectorAll('.step-pill[aria-current="step"]').length,
    pills: pills.length,
    donePills: document.querySelectorAll('.step-pill.is-done').length,
    views: views.length,
    kinds: slots.map((s) => s.dataset.kind),
    emptyViews: views.filter((v) => v.innerHTML.trim().length === 0).length,
    unknownViews: document.querySelectorAll('#stageViews .view-unknown').length,
    tinyViews: views.filter((v) => { const r = v.getBoundingClientRect(); return r.width < 200 || r.height < 20; }).length,
    stageOverflow: (() => { const c = q('#stageViews'); return c.scrollWidth - c.clientWidth; })(),
    aria: q('#stage') ? q('#stage').getAttribute('aria-label') || '' : '',
    role: q('#stage') ? q('#stage').getAttribute('role') : '',
    prevDisabled: q('#prevBtn') ? q('#prevBtn').disabled : null,
    nextAction: q('#nextBtn') ? q('#nextBtn').dataset.action : '',
    nextLabel: q('#nextBtn') ? q('#nextBtn').textContent.trim() : '',
    hash: location.hash,
    live: q('#live') ? q('#live').textContent : '',
    bodyLen: q('#stepBody') ? q('#stepBody').textContent.length : 0,
    callout: q('#stepCallout') ? q('#stepCallout').textContent : '',
    rememberShown: q('#stepRemember') ? (!q('#stepRemember').hidden && q('#stepRemember').textContent.length > 10) : false,
    rememberLabel: q('#stepRemember') && !q('#stepRemember').hidden && q('#stepRemember .callout-label') ? q('#stepRemember .callout-label').textContent : '',
    h1: q('#lessonTitle') ? q('#lessonTitle').textContent : '',
    h1Focusable: q('#lessonTitle') ? q('#lessonTitle').getAttribute('tabindex') : null,
    eyebrowHead: q('.lesson-eyebrow') ? q('.lesson-eyebrow').textContent.replace(/\s+/g, ' ').trim() : '',
    diagramLabel: q('.lesson') ? q('.lesson').dataset.lesson : '',
    pillsHorizOverflowOk: (() => { const l = q('#stepStrip'); return l ? l.scrollWidth <= l.clientWidth + 2 || getComputedStyle(l).overflowX === 'auto' : false; })(),
  };
})()
"""

JS_PG_STATE = r"""
(() => {
  const q = (s) => document.querySelector(s);
  const stat = (id) => (document.getElementById(id) || {}).textContent || '';
  const cell = (a) => { const el = q('#pgMem .pg-mem-cell[data-addr="' + a + '"]'); return el ? { text: el.textContent, nz: el.classList.contains('is-nonzero'), changed: el.classList.contains('is-changed') } : null; };
  return {
    msg: q('#pgMsg') ? q('#pgMsg').textContent : '',
    msgError: q('#pgMsg') ? q('#pgMsg').classList.contains('is-error') : false,
    msgOk: q('#pgMsg') ? q('#pgMsg').classList.contains('is-ok') : false,
    phase: stat('pgStatPhase'),
    steps: stat('pgStatSteps'),
    pc: stat('pgStatPc'),
    z: stat('pgStatZ'),
    regs: [0, 1, 2, 3].map((i) => { const el = q('.cpu-reg[data-reg="R' + i + '"] .cpu-reg-v'); return el ? el.textContent : ''; }),
    on: [...document.querySelectorAll('.cpu-box.on')].map((e) => e.dataset.part),
    ir: q('.cpu-val.cpu-ir') ? q('.cpu-val.cpu-ir').textContent : '',
    phaseName: q('.cpu-phase-name') ? q('.cpu-phase-name').textContent : '',
    phaseNote: q('.cpu-phase-note') ? q('.cpu-phase-note').textContent : '',
    logCount: document.querySelectorAll('#pgLog .log-line').length,
    logFirst: q('#pgLog .log-line') ? q('#pgLog .log-line').textContent : '',
    logLast: q('#pgLog .log-line.is-latest') ? q('#pgLog .log-line.is-latest').textContent : '',
    logEmpty: !!q('#pgLog .log-empty'),
    runDisabled: q('#pgRun') ? q('#pgRun').disabled : null,
    pauseDisabled: q('#pgPause') ? q('#pgPause').disabled : null,
    stepDisabled: q('#pgStep') ? q('#pgStep').disabled : null,
    asmDisabled: q('#pgAssemble') ? q('#pgAssemble').disabled : null,
    memCount: document.querySelectorAll('#pgMem .pg-mem-cell').length,
    memNonZero: document.querySelectorAll('#pgMem .pg-mem-cell.is-nonzero').length,
    cell0: cell(0), cell1: cell(1), cell5: cell(5), cell252: cell(252), cell253: cell(253), cell254: cell(254), cell255: cell(255),
  };
})()
"""


def q(value):
    """JS string literal."""
    return json.dumps(value)


def step_ready_expr(step_no, total, title):
    live = f"Step {step_no} of {total}: {title}"
    return (
        f"document.querySelector('#stepEyebrow') && document.querySelector('#stepEyebrow').textContent === {q(f'Step {step_no} of {total}')} "
        f"&& document.querySelector('#stepTitle') && document.querySelector('#stepTitle').textContent === {q(title)} "
        f"&& document.querySelector('#live') && document.querySelector('#live').textContent === {q(live)}"
    )


def open_step(cdp, lesson_id, step_no, total, title, timeout=8):
    cdp.evaluate(f"location.hash = {q(f'#/lesson/{lesson_id}/{step_no}')}; true")
    return cdp.wait_for(step_ready_expr(step_no, total, title), timeout=timeout)


def fetch_lessons(cdp):
    return cdp.evaluate("""
    import('./js/lessons.js').then((m) => m.LESSONS.map((l) => {
      const pos = m.lessonPosition(l);
      return { id: l.id, title: l.title, module: pos.module.name, moduleIndex: pos.module.index,
        indexInModule: pos.indexInModule, countInModule: pos.countInModule, len: l.steps.length,
        steps: l.steps.map((s) => ({ title: s.title, short: s.short, remember: !!s.remember,
          kinds: s.views.map((v) => v.kind),
          interactive: s.views.some((v) => (v.kind === 'bits' && v.editable) || v.kind === 'flow') })) };
    }))
    """, await_promise=True)


def norm(chips):
    """Chip textContent without the visual gap between label and value ("DEC5" -> "DEC5")."""
    return [str(c).replace(" ", "").replace("\u00a0", "") for c in chips]


def set_pg_source(cdp, text):
    cdp.evaluate("(() => { const t = document.querySelector('#pgSource'); t.value = " + q(text) + "; t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()")


def set_pg_speed(cdp, value):
    cdp.evaluate("(() => { const s = document.querySelector('#pgSpeed'); s.value = " + q(str(value)) + "; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")


# ---------------------------------------------------------------------------
# phases


def phase_home(cdp, ck, shots=False):
    cdp.goto(BASE + "/?go=home")
    ok = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#stepEyebrow') && document.querySelector('#stepEyebrow').textContent === 'Step 1 of 6'", timeout=10)
    ck.check("home loads and redirects to the first lesson at step 1", ok, cdp.evaluate("location.href + ' | ' + document.title"))
    info = cdp.evaluate(JS_STEP_INFO)
    ck.check("landing lesson is 'It's All Bits', canonical hash set", info["h1"] == "It's All Bits" and info["hash"] == "#/lesson/binary-numbers/1", info["h1"] + " | " + info["hash"])
    shell = cdp.evaluate(r"""
    ({
      lessons: document.querySelectorAll('.side-link').length,
      practice: [...document.querySelectorAll('.practice-link')].map((a) => a.getAttribute('href')),
      skips: !!document.querySelector('.skip-link'),
      skipHref: document.querySelector('.skip-link').getAttribute('href'),
      topbar: !!document.querySelector('header.topbar'),
      main: document.querySelector('main') && document.querySelector('main').tagName,
      sidebar: document.querySelector('#sidebar') && document.querySelector('#sidebar').tagName,
      count: document.querySelector('#sideCount').textContent,
      groups: document.querySelectorAll('.side-group').length,
      moduleHeads: [...document.querySelectorAll('.side-nav .side-group-title')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()),
      sideNum: [...document.querySelectorAll('.side-link .side-num')].map((e) => e.textContent),
      docTitle: document.title,
      theme: document.documentElement.getAttribute('data-theme'),
      kbd: document.querySelector('#searchKbd').textContent,
      h: document.querySelector('.topbar').getBoundingClientRect().height,
      sidebarW: document.querySelector('#sidebar').getBoundingClientRect().width,
      menuHidden: getComputedStyle(document.querySelector('#menuBtn')).display === 'none',
      themeIcos: document.querySelectorAll('#themeBtn .theme-ico').length,
      themeLabel: document.querySelector('#themeBtn').getAttribute('aria-label'),
      themeTitle: document.querySelector('#themeBtn').getAttribute('title'),
      themePressed: document.querySelector('#themeBtn').getAttribute('aria-pressed'),
      themeW: Math.round(document.querySelector('#themeBtn').getBoundingClientRect().width),
      themeH: Math.round(document.querySelector('#themeBtn').getBoundingClientRect().height),
      searchH: Math.round(document.querySelector('#searchBtn').getBoundingClientRect().height),
      brand: document.querySelector('.brand-name').textContent,
      brandMark: !!document.querySelector('.brand-mark svg, svg.brand-mark'),
      practiceNames: [...document.querySelectorAll('.practice-name')].map((e) => e.textContent),
      sideFootLink: document.querySelector('#resetBtn') ? document.querySelector('#resetBtn').textContent : '',
      groupHeadStyle: (() => { const h = document.querySelector('.side-group-title'); const l = document.querySelector('.side-link:not([aria-current="page"])'); const cs = getComputedStyle(h); const ls = getComputedStyle(l); return { hSize: parseFloat(cs.fontSize), hWeight: cs.fontWeight, hTransform: cs.textTransform, lSize: parseFloat(ls.fontSize), lWeight: ls.fontWeight }; })(),
      activeLink: (() => { const a = document.querySelector('.side-link[aria-current="page"]'); return a ? a.dataset.lesson : ''; })(),
      activeBar: (() => { const a = document.querySelector('.side-link[aria-current="page"]'); return a ? getComputedStyle(a).borderLeftColor : ''; })(),
    })
    """)
    ck.check("shell: skip link to #main, topbar, sidebar, main landmark, 15 lessons, 5 module groups, 2 practice links with reset",
             shell["skips"] and shell["skipHref"] == "#main" and shell["topbar"] and shell["main"] == "MAIN" and shell["sidebar"] == "ASIDE" and shell["lessons"] == 15 and shell["groups"] == 5
             and shell["practice"] == ["#/playground/cpu", "#/drill/intuition"] and shell["sideFootLink"] == "Reset progress", shell)
    ck.check("sidebar lists modules 01–05 in order and numbers lessons 01–15",
             len(shell["moduleHeads"]) == 5 and shell["moduleHeads"][0].startswith("Module 01") and "Bits & numbers" in shell["moduleHeads"][0]
             and shell["moduleHeads"][4].startswith("Module 05") and "Programs & the OS" in shell["moduleHeads"][4] and shell["sideNum"] == [f"{i:02d}" for i in range(1, 16)], shell["moduleHeads"])
    ck.check("brand is 'Computer Fundamentals' with a mark; practice links name CPU Playground and Machine Intuition Drill",
             shell["brand"] == "Computer Fundamentals" and shell["brandMark"] and shell["practiceNames"] == ["CPU Playground", "Machine Intuition Drill"], [shell["brand"], shell["practiceNames"]])
    ck.check("shell chrome: progress reads '0 of 15 complete', desktop menu hidden, ~60px topbar, 272px sidebar",
             shell["count"] == "0 of 15 complete" and shell["menuHidden"] and 56 <= shell["h"] <= 64 and 260 <= shell["sidebarW"] <= 285, shell)
    ck.check("theme toggle: 34px square with two inline icons, labelled, aria-pressed=false, light by default, shortcut hint set",
             shell["theme"] == "light" and shell["kbd"] in ("Ctrl K", "⌘K") and shell["themeIcos"] == 2 and shell["themePressed"] == "false"
             and shell["themeLabel"] == "Switch to dark theme" and shell["themeTitle"] == "Switch to dark theme"
             and shell["themeW"] == 34 and shell["themeH"] == 34 and shell["searchH"] == 34, shell)
    ck.check("sidebar hierarchy: mono uppercase 12px/700 headings outweigh 13.5px/500 lesson rows; active row carries the accent bar and tint",
             shell["groupHeadStyle"]["hSize"] == 12 and int(shell["groupHeadStyle"]["hWeight"]) >= 700 and shell["groupHeadStyle"]["hTransform"] == "uppercase"
             and shell["groupHeadStyle"]["lSize"] == 13.5 and int(shell["groupHeadStyle"]["lWeight"]) == 500
             and shell["activeLink"] == "binary-numbers" and shell["activeBar"] == "rgb(37, 99, 235)", shell["groupHeadStyle"])
    ck.check("first step: two circuit views rendered, trade-off + remember callouts shown, stage is role=img with a full label",
             info["views"] == 2 and info["kinds"] == ["circuit", "circuit"] and info["unknownViews"] == 0 and info["emptyViews"] == 0 and info["role"] == "img"
             and info["aria"].startswith("Binary number diagrams. Step 1 of 6:") and info["callout"].startswith("Trade-off") and info["rememberShown"] and info["rememberLabel"] == "Remember",
             {k: info[k] for k in ("views", "kinds", "role", "aria", "rememberShown", "rememberLabel")})
    ck.check("lesson page furniture: module eyebrow, h1 focusable, 6 pills, 3 learn items, 3 takeaways, quiz with model answer, 3 meta chips",
             info["eyebrowHead"] != "" and info["h1Focusable"] == "-1" and info["pills"] == 6
             and cdp.evaluate("document.querySelectorAll('.learn li').length") == 3 and cdp.evaluate("document.querySelectorAll('.takeaway-list li').length") == 3
             and cdp.evaluate("document.querySelectorAll('.quiz-card details.quiz-answer').length") == 1 and cdp.evaluate("document.querySelectorAll('.meta-chip').length") == 3
             and "Lesson 1 of 2" in info["eyebrowHead"] and "Module 01" in info["eyebrowHead"], info["eyebrowHead"])
    ck.check("no console errors on the landing page", not cdp.take_errors(), cdp.errors)


def phase_lessons(cdp, ck, shots):
    lessons = fetch_lessons(cdp)
    ck.check("lessons module exposes 15 lessons in order with 5–7 steps (last lesson has 7)",
             len(lessons) == 15 and [l["id"] for l in lessons] == EXPECTED_IDS and all(5 <= len(l["steps"]) <= 7 for l in lessons) and lessons[-1]["len"] == 7 and sum(l["len"] for l in lessons) == 91,
             [l["id"] for l in lessons])
    cdp.take_errors()

    shot_map = {
        ("binary-numbers", 3): "01-bits.png",
        ("logic-gates", 5): "02-logic-gates.png",
        ("cpu-cycle", 4): "03-cpu-cycle.png",
        ("machine-code", 4): "04-machine-code.png",
        ("cpu-caches", 6): "05-caches.png",
        ("memory-hierarchy", 5): "06-latency-ladder.png",
        ("filesystems", 5): "07-filesystems.png",
        ("processes-threads", 2): "08-processes.png",
        ("putting-it-together", 6): "09-capstone.png",
        ("encoding-data", 3): "lesson-encoding-data.png",
        ("ram-and-addresses", 2): "lesson-ram-and-addresses.png",
        ("disks-and-ssds", 4): "lesson-disks-and-ssds.png",
        ("compiling-running", 2): "lesson-compiling-running.png",
        ("kernel-syscalls", 2): "lesson-kernel-syscalls.png",
        ("interrupts", 3): "lesson-interrupts.png",
    }

    total_steps = 0
    visited_kinds = set()
    for li, lesson in enumerate(lessons):
        lid, ltitle, steps, n = lesson["id"], lesson["title"], lesson["steps"], lesson["len"]
        total_steps += n
        cdp.goto(f"{BASE}/?go=lesson{li}#/lesson/{lid}")
        ok = cdp.wait_for(step_ready_expr(1, n, steps[0]["title"]), timeout=10)
        ck.check(f"[{lid}] loads at step 1 of {n} from a lesson-only hash", ok and cdp.evaluate("location.hash") == f"#/lesson/{lid}/1", cdp.evaluate("location.hash + ' | ' + document.title"))
        head = cdp.evaluate("""
        ({
          h1: document.querySelector('#lessonTitle').textContent,
          eyebrow: document.querySelector('.lesson-eyebrow').textContent.replace(/\\s+/g, ' ').trim(),
          pills: document.querySelectorAll('.step-pill').length,
          sub: document.querySelector('.lesson-sub').textContent.length,
          learn: document.querySelectorAll('.learn li').length,
          takeaways: document.querySelectorAll('.takeaway-list li').length,
          level: (document.querySelector('.meta-chip.meta-level') || {}).textContent || '',
          chips: [...document.querySelectorAll('.meta-chip')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim()),
          title: document.title,
          docTheme: document.documentElement.getAttribute('data-theme'),
        })
        """)
        want_eyebrow = f"Module {lesson['moduleIndex']} · {lesson['module']}"
        ck.check(f"[{lid}] header: h1, module eyebrow, subtitle, {n} pills, 3 learn, 3 takeaways",
                 head["h1"] == ltitle and want_eyebrow in head["eyebrow"] and f"Lesson {lesson['indexInModule']} of {lesson['countInModule']}" in head["eyebrow"]
                 and head["pills"] == n and head["sub"] > 30 and head["learn"] == 3 and head["takeaways"] == 3 and head["title"] == f"{ltitle} · Computer Fundamentals",
                 head)

        broke = False
        for i in range(n):
            total_no = i + 1
            tag = f"[{lid}] step {total_no} ({steps[i]['title']})"
            ready = cdp.wait_for(step_ready_expr(total_no, n, steps[i]["title"]), timeout=6)
            if not ready:
                ck.check(f"{tag}: panel, live region and title updated", False, cdp.evaluate("document.querySelector('#stepEyebrow').textContent + ' / ' + document.querySelector('#stepTitle').textContent"))
                broke = True
                break
            info = cdp.evaluate(JS_STEP_INFO)
            want_role = "group" if steps[i]["interactive"] else "img"
            visited_kinds.update(info["kinds"])
            ok_step = (info["eyebrow"] == f"Step {total_no} of {n}" and info["title"] == steps[i]["title"] and info["currentPill"] == str(total_no) and info["pillAria"] == 1
                       and info["donePills"] == i and info["views"] == len(steps[i]["kinds"]) and info["kinds"] == steps[i]["kinds"]
                       and info["emptyViews"] == 0 and info["unknownViews"] == 0 and info["tinyViews"] == 0 and info["stageOverflow"] <= 2 and info["bodyLen"] > 120
                       and info["role"] == want_role and f"Step {total_no} of {n}: {steps[i]['title']}" in info["aria"]
                       and info["live"] == f"Step {total_no} of {n}: {steps[i]['title']}")
            ck.check(f"{tag}: rendered (panel, pill, live, {len(steps[i]['kinds'])} view(s) {','.join(steps[i]['kinds'])}, role={want_role})", ok_step, {k: info[k] for k in ("eyebrow", "title", "currentPill", "donePills", "views", "kinds", "tinyViews", "stageOverflow", "role", "aria", "live", "bodyLen")})
            ok_nav = (info["prevDisabled"] == (i == 0) and info["hash"] == f"#/lesson/{lid}/{total_no}" and ((info["nextAction"] == "finish") == (i == n - 1))
                      and info["callout"].startswith("Trade-off") and info["h1"] == ltitle and info["rememberShown"] == steps[i]["remember"]
                      and info["pillsHorizOverflowOk"])
            ck.check(f"{tag}: Back/Next state, remember callout, hash in sync", ok_nav, {k: info[k] for k in ("prevDisabled", "nextAction", "nextLabel", "hash", "rememberShown", "callout")})
            if shots and (lid, total_no) in shot_map:
                time.sleep(0.45)
                cdp.screenshot(shot_map[(lid, total_no)], shots)
            if i < n - 1:
                if i % 2 == 0:
                    cdp.key("ArrowRight", "ArrowRight", 39)
                else:
                    cdp.evaluate("document.querySelector('#nextBtn').click(); true")
                if not cdp.wait_for(step_ready_expr(total_no + 1, n, steps[i + 1]["title"]), timeout=6):
                    ck.check(f"{tag}: advances to step {total_no + 1}", False, cdp.evaluate("location.hash + ' | ' + document.querySelector('#stepEyebrow').textContent"))
                    broke = True
                    break
            else:
                cdp.evaluate("document.querySelector('#nextBtn').click(); true")
                time.sleep(0.45)
                fin = cdp.evaluate("({ active: document.activeElement && document.activeElement.id, y: window.scrollY, action: document.querySelector('#nextBtn').dataset.action, label: document.querySelector('#nextBtn').textContent })")
                ck.check(f"{tag}: last step's 'Finish lesson' jumps to Key takeaways and focuses it", fin["action"] == "finish" and "Finish lesson" in fin["label"] and fin["active"] == "takeaways" and fin["y"] > 120, fin)
                cdp.evaluate("window.scrollTo(0, 0); true")
        errs = cdp.take_errors()
        ck.check(f"[{lid}] zero console errors across all {n} steps", not errs, "; ".join(errs[:4]))
        if broke:
            continue

    ck.check(f"all {len(ALL_VIEW_KINDS)} view kinds were rendered while walking the course", visited_kinds >= ALL_VIEW_KINDS, sorted(visited_kinds))
    ck.check("course has 91 steps in total (15 lessons)", total_steps == 91, total_steps)

    # ArrowLeft goes back a step
    cdp.goto(f"{BASE}/?go=back#/lesson/cpu-caches/3")
    ok = cdp.wait_for(step_ready_expr(3, 6, lessons[5]["steps"][2]["title"]), timeout=8)
    cdp.key("ArrowLeft", "ArrowLeft", 37)
    ok2 = cdp.wait_for(step_ready_expr(2, 6, lessons[5]["steps"][1]["title"]), timeout=5)
    ck.check("ArrowLeft moves back one step (and updates the hash)", ok and ok2 and cdp.evaluate("location.hash") == "#/lesson/cpu-caches/2", cdp.evaluate("location.hash"))
    ck.check("no console errors after keyboard back navigation", not cdp.take_errors(), cdp.errors)


def phase_interactions(cdp, ck):
    # --- editable bits view (step 2 of binary-numbers)
    cdp.goto(f"{BASE}/?go=bits#/lesson/binary-numbers/2")
    ok = cdp.wait_for(step_ready_expr(2, 6, "Counting with light switches"), timeout=8)
    bits0 = cdp.evaluate("({ role: document.querySelector('#stage').getAttribute('role'), editable: document.querySelectorAll('#stageViews button.bit[data-bit]').length, chips: [...document.querySelectorAll('#stageViews .chip')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()), pressed: [...document.querySelectorAll('#stageViews button.bit')].map((b) => b.getAttribute('aria-pressed')), live: document.querySelector('#stageViews .chip-row').getAttribute('aria-live'), cells: document.querySelectorAll('#stageViews .cells .cell').length })")
    ck.check("editable bits: three toggle buttons, DEC 5 / HEX 0x5 chips, stage switches to role=group, live chips, 0–7 table below",
             ok and bits0["role"] == "group" and bits0["editable"] == 3 and bits0["pressed"] == ["true", "false", "true"] and norm(bits0["chips"]) == ["DEC5", "HEX0x5", "BITS3"] and bits0["live"] == "polite" and bits0["cells"] == 8, bits0)
    cdp.evaluate("document.querySelector('#stageViews button.bit[data-bit=\"2\"]').click(); true")
    time.sleep(0.2)
    bits1 = cdp.evaluate("({ chips: [...document.querySelectorAll('#stageViews .chip')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()), pressed: [...document.querySelectorAll('#stageViews button.bit')].map((b) => b.getAttribute('aria-pressed')), text: document.querySelector('#stageViews .bits').textContent.replace(/\\s+/g, ' '), focus: document.activeElement && document.activeElement.className })")
    ck.check("toggling the right-hand bit turns 101 into 100: chips read DEC 4 / 0x4 and aria-pressed updates",
             norm(bits1["chips"]) == ["DEC4", "HEX0x4", "BITS3"] and bits1["pressed"] == ["true", "false", "false"], bits1)
    cdp.evaluate("document.querySelector('#stageViews button.bit[data-bit=\"2\"]').click(); true")
    time.sleep(0.15)
    cdp.key("ArrowRight", "ArrowRight", 39)
    ok_next = cdp.wait_for(step_ready_expr(3, 6, "Place values"), timeout=5)
    back = cdp.evaluate("({ bits: document.querySelectorAll('#stageViews button.bit').length, chips: [...document.querySelectorAll('#stageViews .chip')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()) })")
    ck.check("toggling back restores 101; stepping away renders the non-editable highlight view (no buttons, DEC 170)", ok_next and back["bits"] == 0 and norm(back["chips"]) == ["DEC170", "HEX0xAA", "BITS8"], back)

    # --- flow view links back to a lesson (capstone step 1)
    cdp.goto(f"{BASE}/?go=flow#/lesson/putting-it-together/1")
    ok = cdp.wait_for(step_ready_expr(1, 7, "A key goes down"), timeout=8)
    flow = cdp.evaluate("({ steps: document.querySelectorAll('#stageViews .flow-step').length, now: document.querySelectorAll('#stageViews .flow-step.now').length, done: document.querySelectorAll('#stageViews .flow-step.done').length, links: [...document.querySelectorAll('#stageViews .flow-link')].map((a) => a.getAttribute('href')), role: document.querySelector('#stage').getAttribute('role'), label: document.querySelector('#stageViews .flow-step.now .flow-label').textContent, detail: document.querySelector('#stageViews .flow-detail').textContent.length })")
    ck.check("flow view: 7 numbered journey steps, current highlighted with detail, lesson links on every stage, stage is role=group",
             ok and flow["steps"] == 7 and flow["now"] == 1 and flow["done"] == 0 and len(flow["links"]) == 7 and flow["role"] == "group" and flow["detail"] > 40 and flow["links"][0] == "#/lesson/interrupts/1" and flow["links"][6] == "#/lesson/logic-gates/1", flow)
    cdp.evaluate("document.querySelector('#stageViews .flow-step.now .flow-link').click(); true")
    ok = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === 'Who Actually Runs Your App' && document.querySelector('#stepEyebrow').textContent === 'Step 1 of 6'", timeout=6)
    ck.check("clicking a flow link opens the linked lesson at step 1, scrolled to the top", ok and cdp.evaluate("location.hash") == "#/lesson/interrupts/1" and cdp.evaluate("window.scrollY") < 5, cdp.evaluate("location.hash + ' y=' + window.scrollY"))

    # --- autoplay
    cdp.goto(f"{BASE}/?go=autoplay#/lesson/logic-gates/2")
    ok = cdp.wait_for(step_ready_expr(2, 6, "AND, OR, NOT"), timeout=8)
    st = cdp.evaluate("({ pressed: document.querySelector('#playBtn').getAttribute('aria-pressed'), label: document.querySelector('#playBtn').textContent.trim() })")
    ck.check("autoplay test page loaded at step 2; autoplay off by default (Play, aria-pressed=false)", ok and st["pressed"] == "false" and st["label"] == "Play", st)
    cdp.evaluate("document.querySelector('#playBtn').click(); true")
    time.sleep(0.25)
    on = cdp.evaluate("({ pressed: document.querySelector('#playBtn').getAttribute('aria-pressed'), card: document.querySelector('#stageCard').classList.contains('is-playing'), label: document.querySelector('#playBtn').textContent.trim() })")
    ck.check("pressing Play starts autoplay (aria-pressed=true, progress bar armed, label Pause)", on["pressed"] == "true" and on["card"] and on["label"] == "Pause", on)
    cdp.evaluate("document.querySelector('#nextBtn').click(); true")
    time.sleep(0.25)
    off = cdp.evaluate("({ pressed: document.querySelector('#playBtn').getAttribute('aria-pressed'), card: document.querySelector('#stageCard').classList.contains('is-playing'), step: document.querySelector('#stepEyebrow').textContent })")
    ck.check("manual navigation pauses autoplay", off["pressed"] == "false" and not off["card"] and off["step"] == "Step 3 of 6", off)
    cdp.evaluate("document.querySelector('#playBtn').click(); true")
    time.sleep(0.2)
    cdp.evaluate("document.querySelector('#playBtn').click(); true")
    time.sleep(0.2)
    paused = cdp.evaluate("({ pressed: document.querySelector('#playBtn').getAttribute('aria-pressed'), step: document.querySelector('#stepEyebrow').textContent })")
    ck.check("clicking Play again pauses and stays on the same step", paused["pressed"] == "false" and paused["step"] == "Step 3 of 6", paused)

    # --- fullscreen button (real fullscreen or the faux fallback)
    cdp.goto(f"{BASE}/?go=fs#/lesson/cpu-cycle/4")
    ok = cdp.wait_for(step_ready_expr(4, 6, "Execute"), timeout=8)
    cdp.evaluate("document.querySelector('#fsBtn').click(); true")
    time.sleep(0.6)
    fs = cdp.evaluate("({ real: document.fullscreenElement === document.querySelector('#stageCard'), faux: document.querySelector('#stageCard').classList.contains('is-faux-fs'), pressed: document.querySelector('#fsBtn').getAttribute('aria-pressed'), label: document.querySelector('#fsBtn').getAttribute('aria-label'), txt: document.querySelector('#fsBtn .tool-txt').textContent, cardW: Math.round(document.querySelector('#stageCard').getBoundingClientRect().width) })")
    ck.check("Fullscreen enlarges the stage card (real fullscreen or faux fallback) and flips the button to Exit", ok and (fs["real"] or fs["faux"]) and fs["pressed"] == "true" and fs["label"] == "Exit fullscreen" and fs["txt"] == "Exit" and fs["cardW"] >= 1300, fs)
    if fs["real"]:
        cdp.evaluate("document.exitFullscreen(); true")
    else:
        cdp.key("Escape", "Escape", 27)
    time.sleep(0.6)
    fs2 = cdp.evaluate("({ real: !!document.fullscreenElement, faux: document.querySelector('#stageCard').classList.contains('is-faux-fs'), pressed: document.querySelector('#fsBtn').getAttribute('aria-pressed'), label: document.querySelector('#fsBtn').getAttribute('aria-label'), cardW: Math.round(document.querySelector('#stageCard').getBoundingClientRect().width) })")
    ck.check("leaving fullscreen restores the layout and the button label", (not fs2["real"]) and (not fs2["faux"]) and fs2["pressed"] == "false" and fs2["label"] == "Enter fullscreen" and fs2["cardW"] < 1300, fs2)

    # --- a11y basics + reduced motion
    cdp.evaluate("document.querySelector('.skip-link').focus(); true")
    time.sleep(0.35)
    skip = cdp.evaluate("(() => { const s = document.querySelector('.skip-link'); const r = s.getBoundingClientRect(); return { top: Math.round(r.top), href: s.getAttribute('href'), focus: document.activeElement === s }; })()")
    ck.check("skip link targets #main and becomes visible when focused", skip["href"] == "#main" and skip["focus"] and skip["top"] >= 0, skip)
    cdp.evaluate("document.querySelector('#lessonTitle').focus(); true")
    cdp.cmd("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
    time.sleep(0.15)
    cdp.evaluate("document.querySelector('#nextBtn').click(); true")
    ok_rm = cdp.wait_for(step_ready_expr(5, 6, "PC moves on"), timeout=5)
    dur = cdp.evaluate("({ a: getComputedStyle(document.querySelector('#stageViews .view')).animationDuration, t: getComputedStyle(document.querySelector('#stageViews .view')).transitionDuration, html: getComputedStyle(document.documentElement).scrollBehavior })")
    ck.check("prefers-reduced-motion: step change still works and animations/transitions are effectively instant", ok_rm and dur["a"] in ("1e-06s", "0.001ms", "0s") and dur["t"] in ("1e-06s", "0.001ms", "0s"), dur)
    cdp.cmd("Emulation.setEmulatedMedia", {"features": []})
    time.sleep(0.1)
    ck.check("no console errors in interaction / a11y checks", not cdp.take_errors(), cdp.errors)


def phase_deeplink_and_notfound(cdp, ck):
    cdp.goto(f"{BASE}/?go=deep#/lesson/cpu-caches/4")
    ok = cdp.wait_for(step_ready_expr(4, 6, "Temporal and spatial locality"), timeout=10)
    info = cdp.evaluate(JS_STEP_INFO)
    ck.check("deep link #/lesson/cpu-caches/4 opens on step 4 directly (annotation view, 3 done pills, correct heading)",
             ok and info["currentPill"] == "4" and info["donePills"] == 3 and info["h1"] == "Why Locality Rules" and info["views"] == 1 and info["kinds"] == ["annotation"] and info["hash"] == "#/lesson/cpu-caches/4",
             {k: info[k] for k in ("currentPill", "donePills", "h1", "views", "kinds", "hash")})

    cdp.goto(f"{BASE}/?go=clamp#/lesson/cpu-caches/99")
    ok = cdp.wait_for(step_ready_expr(6, 6, "Column order, and the 10× gap"), timeout=8)
    ck.check("step number above the range clamps to the last step and canonicalises the hash", ok and cdp.evaluate("location.hash") == "#/lesson/cpu-caches/6", cdp.evaluate("location.hash"))

    cdp.goto(f"{BASE}/?go=clamp0#/lesson/cpu-caches/0")
    ok = cdp.wait_for(step_ready_expr(1, 6, "The gap"), timeout=8)
    ck.check("step number below the range clamps to step 1", ok and cdp.evaluate("location.hash") == "#/lesson/cpu-caches/1", cdp.evaluate("location.hash"))

    cdp.goto(f"{BASE}/?go=clampabc#/lesson/cpu-caches/abc")
    ok = cdp.wait_for(step_ready_expr(1, 6, "The gap"), timeout=8)
    ck.check("non-numeric step falls back to step 1", ok and cdp.evaluate("location.hash") == "#/lesson/cpu-caches/1", cdp.evaluate("location.hash"))

    # last visited lesson + step is remembered and resumed from a bare URL
    cdp.goto(f"{BASE}/?go=last#/lesson/memory-hierarchy/5")
    ok = cdp.wait_for(step_ready_expr(5, 6, "Human scale"), timeout=8)
    cdp.goto(f"{BASE}/?go=resume")
    ok2 = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === 'The Latency Ladder' && document.querySelector('#stepEyebrow').textContent === 'Step 5 of 6'", timeout=8)
    ck.check("a bare URL with no hash resumes the last visited lesson and step (#/lesson/memory-hierarchy/5)", ok and ok2 and cdp.evaluate("location.hash") == "#/lesson/memory-hierarchy/5", cdp.evaluate("location.hash"))
    ck.check("the resumed step is fully rendered (ladder view, 8 rows, human-scale chips)", cdp.evaluate("document.querySelectorAll('#stageViews .view-ladder .ladder-row').length") == 8 and cdp.evaluate("document.querySelectorAll('#stageViews .ladder-human').length") == 8)

    # unknown lesson id
    cdp.evaluate("location.hash = '#/lesson/no-such-lesson/2'; true")
    ok = cdp.wait_for("document.querySelector('.notfound') !== null", timeout=5)
    nf = cdp.evaluate("({ h1: document.querySelector('.notfound h1').textContent, side: document.querySelectorAll('.side-link').length, topbar: !!document.querySelector('.topbar'), title: document.title, what: document.querySelector('#nfWhat').textContent, links: [...document.querySelectorAll('.notfound-actions a')].map((a) => a.getAttribute('href')) })")
    ck.check("unknown lesson id shows the in-shell not-found view with sidebar intact and a way back",
             ok and "not in the course" in nf["h1"] and nf["side"] == 15 and nf["topbar"] and nf["title"].startswith("Page not found") and nf["what"] == "#no-such-lesson"
             and nf["links"] == ["#/lesson/binary-numbers/1", "#/playground/cpu", "#/drill/intuition"], nf)

    # unknown route, with markup in the hash: must be shown as text, never parsed as HTML
    payload = '<img src=x onerror="window.__nfXss=1">'
    cdp.evaluate("location.hash = " + q("#/nowhere/" + payload) + "; true")
    ok = cdp.wait_for("document.querySelector('.notfound code') !== null", timeout=5)
    nf2 = cdp.evaluate("({ injected: !!document.querySelector('.notfound img'), xss: window.__nfXss === undefined, code: document.querySelector('#nfWhat') ? document.querySelector('#nfWhat').textContent : '', total: document.querySelector('.notfound').textContent, active: document.querySelectorAll('.side-link[aria-current]').length })")
    ck.check("unknown route → not-found; markup in the hash is rendered as inert text; no nav item is marked current",
             ok and not nf2["injected"] and nf2["xss"] and "<img" in nf2["code"] and "<img" in nf2["total"] and nf2["active"] == 0, nf2)
    cdp.evaluate("document.querySelector('.notfound a.btn-primary').click(); true")
    ok = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === \"It's All Bits\"", timeout=6)
    ck.check("not-found 'Start with lesson 1' link returns to the first lesson", ok and cdp.evaluate("location.hash") == "#/lesson/binary-numbers/1", cdp.evaluate("location.hash"))
    ck.check("no console errors in deep-link / not-found checks", not cdp.take_errors(), cdp.errors)


def phase_persistence(cdp, ck, shots):
    # --- mark complete persists across reload
    cdp.goto(f"{BASE}/?go=complete#/lesson/encoding-data/1")
    ok = cdp.wait_for("document.querySelector('#completeBtn') && document.querySelector('#lessonTitle').textContent === 'Everything Is Bytes'", timeout=8)
    ck.check("loaded Everything Is Bytes for the completion test", ok and cdp.evaluate("document.querySelector('#stepEyebrow').textContent") == "Step 1 of 6")
    before = cdp.evaluate("({ pressed: document.querySelector('#completeBtn').getAttribute('aria-pressed'), count: document.querySelector('#sideCount').textContent })")
    cdp.evaluate("document.querySelector('#completeBtn').click(); true")
    time.sleep(0.25)
    after = cdp.evaluate("({ pressed: document.querySelector('#completeBtn').getAttribute('aria-pressed'), label: document.querySelector('#completeBtn').textContent.trim(), done: document.querySelectorAll('.side-link.is-done').length, count: document.querySelector('#sideCount').textContent, pb: document.querySelector('#sideProgress').getAttribute('aria-valuenow'), fill: document.querySelector('#sideProgressFill').style.width, live: document.querySelector('#live').textContent, stored: JSON.parse(localStorage.getItem('cf:progress:v1') || '{}'), cur: (document.querySelector('.side-link[aria-current=\"page\"]') || {}).dataset ? document.querySelector('.side-link[aria-current=\"page\"]').dataset.lesson : '' })")
    ck.check("Mark complete toggles the button, sidebar check, counter and progress bar", before["pressed"] == "false" and before["count"] == "0 of 15 complete" and after["pressed"] == "true" and after["label"] == "Lesson complete" and after["done"] == 1 and after["count"] == "1 of 15 complete" and after["pb"] == "1" and after["fill"] not in ("", "0%") and after["cur"] == "encoding-data", after)
    ck.check("completion is written to localStorage cf:progress:v1 (completed + last)", isinstance(after["stored"], dict) and "encoding-data" in after["stored"].get("completed", []) and after["stored"].get("last") == {"lesson": "encoding-data", "step": 1}, after["stored"])

    cdp.reload()
    ok = cdp.wait_for("document.querySelector('#completeBtn') && document.querySelector('#lessonTitle').textContent === 'Everything Is Bytes'", timeout=8)
    re1 = cdp.evaluate("({ pressed: document.querySelector('#completeBtn').getAttribute('aria-pressed'), count: document.querySelector('#sideCount').textContent, done: [...document.querySelectorAll('.side-link.is-done')].map((a) => a.dataset.lesson), step: document.querySelector('#stepEyebrow').textContent, hash: location.hash })")
    ck.check("completion survives a reload (button, sidebar, counter, same step and hash)", ok and re1["pressed"] == "true" and re1["count"] == "1 of 15 complete" and re1["done"] == ["encoding-data"] and re1["step"] == "Step 1 of 6" and re1["hash"] == "#/lesson/encoding-data/1", re1)

    # --- last visited step is remembered
    ok_step = open_step(cdp, "encoding-data", 3, 6, "Why 0.1 + 0.2 isn’t 0.3")
    time.sleep(0.2)
    cdp.goto(f"{BASE}/?go=home2")
    ok = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === 'Everything Is Bytes' && document.querySelector('#stepEyebrow').textContent === 'Step 3 of 6'", timeout=8)
    ck.check("a bare URL resumes the last visited lesson and step (#/lesson/encoding-data/3)", ok_step and ok and cdp.evaluate("location.hash") == "#/lesson/encoding-data/3", cdp.evaluate("location.hash"))

    # --- toggling completion off persists too, then mark it back on
    cdp.evaluate("document.querySelector('#completeBtn').click(); true")
    time.sleep(0.2)
    off = cdp.evaluate("({ pressed: document.querySelector('#completeBtn').getAttribute('aria-pressed'), count: document.querySelector('#sideCount').textContent })")
    ck.check("toggling completion off clears the check and the counter", off["pressed"] == "false" and off["count"] == "0 of 15 complete", off)
    cdp.evaluate("document.querySelector('#completeBtn').click(); true")
    time.sleep(0.2)
    on = cdp.evaluate("document.querySelector('#sideCount').textContent")
    ck.check("toggling it back on restores '1 of 15 complete'", on == "1 of 15 complete", on)

    # --- theme toggle persists across reload
    cdp.goto(f"{BASE}/?go=theme#/lesson/cpu-caches/5")
    ok = cdp.wait_for(step_ready_expr(5, 6, "The same loop, two orders"), timeout=8)
    ck.check("loaded cpu-caches step 5 for the theme test, light by default", ok and cdp.evaluate("document.documentElement.getAttribute('data-theme')") == "light")
    anim = cdp.evaluate("(() => { document.querySelector('#themeBtn').click(); return { anim: document.documentElement.classList.contains('theme-anim'), theme: document.documentElement.getAttribute('data-theme'), saved: localStorage.getItem('cf:theme'), label: document.querySelector('#themeBtn').getAttribute('aria-label'), title: document.querySelector('#themeBtn').getAttribute('title'), pressed: document.querySelector('#themeBtn').getAttribute('aria-pressed') }; })()")
    ck.check("theme button switches to dark, saves cf:theme, updates aria-label/title/aria-pressed and starts the 180ms crossfade",
             anim["theme"] == "dark" and anim["saved"] == "dark" and anim["label"] == "Switch to light theme" and anim["title"] == "Switch to light theme" and anim["pressed"] == "true" and anim["anim"] is True, anim)
    time.sleep(0.45)
    th = cdp.evaluate("({ theme: document.documentElement.getAttribute('data-theme'), saved: localStorage.getItem('cf:theme'), anim: document.documentElement.classList.contains('theme-anim'), label: document.querySelector('#themeBtn').getAttribute('aria-label'), title: document.querySelector('#themeBtn').getAttribute('title'), pressed: document.querySelector('#themeBtn').getAttribute('aria-pressed'), bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color, icos: [getComputedStyle(document.querySelector('#themeBtn .ico-moon')).display, getComputedStyle(document.querySelector('#themeBtn .ico-sun')).display], css: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() })")
    ck.check("dark theme applied: body uses dark tokens, sun icon shown, crossfade class removed after it finishes",
             th["theme"] == "dark" and th["saved"] == "dark" and th["anim"] is False and "light theme" in th["label"] and th["pressed"] == "true"
             and th["bg"] == "rgb(14, 16, 19)" and th["ink"] == "rgb(232, 234, 238)" and th["icos"] == ["none", "block"] and th["css"] == "#0e1013", th)
    if shots:
        time.sleep(0.35)
        cdp.screenshot("12-desktop-dark.png", shots)
    cdp.reload()
    ok = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === 'Why Locality Rules' && document.querySelector('#stepEyebrow') && document.querySelector('#stepEyebrow').textContent === 'Step 5 of 6'", timeout=8)
    th2 = cdp.evaluate("({ theme: document.documentElement.getAttribute('data-theme'), label: document.querySelector('#themeBtn').getAttribute('aria-label'), pressed: document.querySelector('#themeBtn').getAttribute('aria-pressed'), dark: getComputedStyle(document.body).backgroundColor, h1: getComputedStyle(document.querySelector('#lessonTitle')).color, surface: getComputedStyle(document.querySelector('.step-panel')).backgroundColor, view: getComputedStyle(document.querySelector('#stageViews .view')).backgroundColor, stepBg: getComputedStyle(document.querySelector('#stage')).backgroundColor, bgToken: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() })")
    ck.check("dark theme survives reload and styles the shell, stage and views with dark tokens (accent #7aa2ff)",
             ok and th2["theme"] == "dark" and "light theme" in th2["label"] and th2["pressed"] == "true" and th2["dark"] == "rgb(14, 16, 19)" and th2["h1"] == "rgb(232, 234, 238)"
             and th2["surface"] == "rgb(20, 23, 27)" and th2["view"] == "rgb(20, 23, 27)" and th2["stepBg"] == "rgb(16, 19, 23)" and th2["bgToken"] == "#7aa2ff", th2)
    cdp.evaluate("document.querySelector('#themeBtn').click(); true")
    time.sleep(0.3)
    th3 = cdp.evaluate("({ theme: document.documentElement.getAttribute('data-theme'), saved: localStorage.getItem('cf:theme'), bg: getComputedStyle(document.body).backgroundColor, pressed: document.querySelector('#themeBtn').getAttribute('aria-pressed') })")
    ck.check("theme button switches back to light and saves it", th3["theme"] == "light" and th3["saved"] == "light" and th3["bg"] == "rgb(251, 251, 252)" and th3["pressed"] == "false", th3)

    # saved preference wins over the OS preference; with no saved preference the OS preference decides
    cdp.evaluate("localStorage.removeItem('cf:theme'); true")
    cdp.cmd("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-color-scheme", "value": "dark"}]})
    cdp.reload()
    ok = cdp.wait_for("document.querySelector('#lessonTitle') !== null", timeout=8)
    os_dark = cdp.evaluate("({ theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor })")
    ck.check("no saved preference → prefers-color-scheme: dark sets the theme before first paint", ok and os_dark["theme"] == "dark" and os_dark["bg"] == "rgb(14, 16, 19)", os_dark)
    cdp.evaluate("document.querySelector('#themeBtn').click(); true")
    time.sleep(0.25)
    cdp.reload()
    ok = cdp.wait_for("document.querySelector('#lessonTitle') !== null", timeout=8)
    saved_wins = cdp.evaluate("({ theme: document.documentElement.getAttribute('data-theme'), saved: localStorage.getItem('cf:theme') })")
    ck.check("a saved preference wins over the OS preference (saved light stays light while the OS says dark)", ok and saved_wins["theme"] == "light" and saved_wins["saved"] == "light", saved_wins)
    cdp.cmd("Emulation.setEmulatedMedia", {"features": []})
    time.sleep(0.1)

    # --- reset progress (with confirm accepted)
    cdp.evaluate("window.confirm = () => true; document.querySelector('#resetBtn').click(); true")
    time.sleep(0.25)
    rst = cdp.evaluate("({ count: document.querySelector('#sideCount').textContent, done: document.querySelectorAll('.side-link.is-done').length, stored: JSON.parse(localStorage.getItem('cf:progress:v1') || '{}'), pressed: document.querySelector('#completeBtn').getAttribute('aria-pressed'), live: document.querySelector('#live').textContent })")
    ck.check("Reset progress clears completed lessons, last position and UI state (confirm respected)",
             rst["count"] == "0 of 15 complete" and rst["done"] == 0 and rst["stored"] == {"completed": [], "last": None, "drillBest": 0} and rst["pressed"] == "false", rst)
    cdp.evaluate("window.confirm = () => false; document.querySelector('#completeBtn').click(); true")
    time.sleep(0.2)
    cdp.evaluate("window.confirm = () => true; document.querySelector('#resetBtn').click(); true")
    time.sleep(0.2)
    ck.check("a declined confirm never runs; re-marking and resetting again leaves a clean slate", cdp.evaluate("document.querySelector('#sideCount').textContent") == "0 of 15 complete" and not cdp.take_errors(), cdp.errors)


def phase_search(cdp, ck):
    cdp.goto(f"{BASE}/?go=search#/lesson/cpu-caches/2")
    cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === 'Why Locality Rules' && document.querySelector('#stepEyebrow').textContent === 'Step 2 of 6'", timeout=8)

    # Ctrl+K (modifiers 2 = Ctrl) opens the dialog
    cdp.key("k", "KeyK", 75, 2)
    opened = cdp.wait_for("!document.querySelector('#searchOverlay').hidden && document.activeElement === document.querySelector('#searchInput')", timeout=4)
    ov = cdp.evaluate("({ hidden: document.querySelector('#searchOverlay').hidden, role: document.querySelector('#searchPanel').getAttribute('role'), modal: document.querySelector('#searchPanel').getAttribute('aria-modal'), expanded: document.querySelector('#searchInput').getAttribute('aria-expanded'), sugg: document.querySelectorAll('.sug-btn').length, btnExpanded: document.querySelector('#searchBtn').getAttribute('aria-expanded'), hint: document.querySelector('#searchResults .search-hint').textContent })")
    ck.check("Ctrl+K opens the search dialog with the input focused, six suggestions, aria-expanded wired",
             opened and ov["hidden"] is False and ov["role"] == "dialog" and ov["modal"] == "true" and ov["sugg"] == 6 and ov["btnExpanded"] == "true" and ov["expanded"] == "false" and "15 lessons" in ov["hint"], ov)

    cdp.type_text("locality")
    found = cdp.wait_for("document.querySelectorAll('.sr-item').length >= 4", timeout=4)
    res = cdp.evaluate(r"""
    ({
      count: document.querySelectorAll('.sr-item').length,
      groups: [...document.querySelectorAll('.sr-group-label')].map((e) => e.textContent),
      badges: [...new Set([...document.querySelectorAll('.sr-badge')].map((e) => e.textContent))],
      titles: [...document.querySelectorAll('.sr-title')].map((e) => e.textContent),
      contexts: [...document.querySelectorAll('.sr-context')].map((e) => e.textContent),
      marks: document.querySelectorAll('.sr-snippet mark').length,
      expanded: document.querySelector('#searchInput').getAttribute('aria-expanded'),
      active: document.querySelector('#searchInput').getAttribute('aria-activedescendant'),
      selected: document.querySelectorAll('.sr-item.is-selected').length,
    })
    """)
    ck.check("typing 'locality' shows grouped, badged results with highlighted snippets; the cache lesson and its steps are included",
             found and res["count"] >= 5 and any(g.startswith("Lessons") for g in res["groups"]) and any(g.startswith("Steps") for g in res["groups"]) and "Lesson" in res["badges"] and "Step" in res["badges"]
             and res["marks"] >= 1 and res["selected"] == 1 and res["expanded"] == "true" and res["active"] == "sr-opt-0"
             and "Why Locality Rules" in res["titles"] and any("Why Locality Rules" in c for c in res["contexts"]), res)
    ck.check("the locality lesson is listed first, followed by its steps", res["titles"][0] == "Why Locality Rules" and "locality" in res["titles"][1].lower(), res["titles"][:4])

    first_sel = cdp.evaluate("document.querySelector('.sr-item.is-selected .sr-title').textContent")
    cdp.key("ArrowDown", "ArrowDown", 40)
    time.sleep(0.2)
    second = cdp.evaluate("({ sel: document.querySelector('.sr-item.is-selected .sr-title').textContent, active: document.querySelector('#searchInput').getAttribute('aria-activedescendant'), step: document.querySelector('#stepEyebrow').textContent, hidden: document.querySelector('#searchOverlay').hidden })")
    ck.check("ArrowDown moves the selection inside the dialog and does not change the lesson step behind it", second["active"] == "sr-opt-1" and second["sel"] != first_sel and second["step"] == "Step 2 of 6" and second["hidden"] is False, second)
    cdp.key("Enter", "Enter", 13)
    done = cdp.wait_for("document.querySelector('#searchOverlay').hidden === true && location.hash.indexOf('#/lesson/cpu-caches/') === 0 && document.activeElement === document.querySelector('#lessonTitle')", timeout=6)
    landed = cdp.evaluate("({ hash: location.hash, title: document.querySelector('#lessonTitle').textContent, stepTitle: document.querySelector('#stepTitle').textContent, focus: document.activeElement.id, hidden: document.querySelector('#searchOverlay').hidden, stepNo: document.querySelector('#stepEyebrow').textContent })")
    ck.check("Enter opens the highlighted result (Temporal and spatial locality, step 4) and moves focus to the lesson heading", done and landed["hidden"] and landed["focus"] == "lessonTitle" and landed["stepTitle"] == "Temporal and spatial locality" and landed["hash"] == "#/lesson/cpu-caches/4", landed)

    # syscall search via Ctrl+K → click the kernel-syscalls step
    cdp.key("k", "KeyK", 75, 2)
    cdp.wait_for("!document.querySelector('#searchOverlay').hidden", timeout=3)
    cdp.type_text("syscall")
    found = cdp.wait_for("[...document.querySelectorAll('.sr-context')].some((e) => e.textContent.indexOf('Kernel') !== -1)", timeout=4)
    sys_res = cdp.evaluate("({ titles: [...document.querySelectorAll('.sr-title')].map((e) => e.textContent), contexts: [...document.querySelectorAll('.sr-context')].map((e) => e.textContent), count: document.querySelectorAll('.sr-item').length })")
    ck.check("searching 'syscall' lists kernel-syscalls steps among the results", found and sys_res["count"] >= 3 and any("Kernel" in c and "kernel-syscalls" not in c for c in sys_res["contexts"]) and any("Open, read, write" in t for t in sys_res["titles"]), sys_res)
    cdp.evaluate("[...document.querySelectorAll('.sr-item')].find((el) => el.querySelector('.sr-context').textContent.indexOf('Kernel') !== -1).click(); true")
    done = cdp.wait_for("document.querySelector('#searchOverlay').hidden === true && location.hash.indexOf('#/lesson/kernel-syscalls/') === 0 && document.activeElement === document.querySelector('#lessonTitle')", timeout=6)
    landed = cdp.evaluate("({ hash: location.hash, title: document.querySelector('#lessonTitle').textContent, stepTitle: document.querySelector('#stepTitle').textContent, focus: document.activeElement.id })")
    ck.check("clicking the syscall result opens The Kernel's Door at the matching step with focus on the heading", done and landed["title"] == "The Kernel’s Door" and landed["focus"] == "lessonTitle" and landed["hash"].startswith("#/lesson/kernel-syscalls/"), landed)

    # markup in the query must never become markup
    cdp.key("/", "Slash", 191)
    opened = cdp.wait_for("!document.querySelector('#searchOverlay').hidden && document.activeElement === document.querySelector('#searchInput')", timeout=4)
    ck.check("'/' opens search when focus is not in a text field", opened)
    step_before = cdp.evaluate("document.querySelector('#stepEyebrow').textContent")
    evil = "<img src=x onerror=window.__searchXss=1>"
    cdp.type_text(evil)
    time.sleep(0.35)
    inj = cdp.evaluate("({ items: document.querySelectorAll('.sr-item').length, empty: document.querySelector('.search-empty') ? document.querySelector('.search-empty').textContent : '', imgs: document.querySelectorAll('#searchResults img').length, xss: window.__searchXss === undefined, emptyStrong: document.querySelector('.search-empty strong') ? document.querySelector('.search-empty strong').textContent : '' })")
    ck.check("markup-like query finds nothing, is shown as inert text, and never executes", inj["items"] == 0 and inj["imgs"] == 0 and inj["xss"] and "<img" in inj["empty"], inj)
    cdp.key("Escape", "Escape", 27)
    time.sleep(0.2)
    ck.check("Escape closes the search dialog; the step behind it never changed", cdp.evaluate("document.querySelector('#searchOverlay').hidden") is True and cdp.evaluate("document.querySelector('#stepEyebrow').textContent") == step_before)

    # focus return, backdrop close, focus trap
    cdp.evaluate("document.querySelector('#searchBtn').focus(); document.querySelector('#searchBtn').click(); true")
    cdp.wait_for("!document.querySelector('#searchOverlay').hidden", timeout=3)
    cdp.key("Escape", "Escape", 27)
    time.sleep(0.2)
    ret = cdp.evaluate("({ hidden: document.querySelector('#searchOverlay').hidden, focus: document.activeElement.id })")
    ck.check("closing with Escape returns focus to the search button", ret["hidden"] and ret["focus"] == "searchBtn", ret)
    cdp.evaluate("document.querySelector('#searchBtn').focus(); document.querySelector('#searchBtn').click(); true")
    cdp.wait_for("!document.querySelector('#searchOverlay').hidden", timeout=3)
    cdp.evaluate("document.querySelector('#searchOverlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); true")
    time.sleep(0.2)
    back = cdp.evaluate("({ hidden: document.querySelector('#searchOverlay').hidden, focus: document.activeElement.id, expanded: document.querySelector('#searchBtn').getAttribute('aria-expanded') })")
    ck.check("clicking the backdrop closes search and restores focus and aria-expanded", back["hidden"] and back["focus"] == "searchBtn" and back["expanded"] == "false", back)

    cdp.evaluate("document.querySelector('#searchBtn').click(); true")
    cdp.wait_for("!document.querySelector('#searchOverlay').hidden", timeout=3)
    cdp.type_text("cache")
    cdp.wait_for("document.querySelectorAll('.sr-item').length >= 3", timeout=4)
    cdp.evaluate("document.querySelector('#searchClose').focus(); true")
    cdp.key("Tab", "Tab", 9)
    time.sleep(0.15)
    trap1 = cdp.evaluate("({ focus: document.activeElement.id, hidden: document.querySelector('#searchOverlay').hidden })")
    cdp.key("Tab", "Tab", 9)
    time.sleep(0.15)
    trap2 = cdp.evaluate("({ focus: document.activeElement.id, hidden: document.querySelector('#searchOverlay').hidden, suggestions: [...document.querySelectorAll('.sr-item')].length })")
    ck.check("focus trap: Tab on the last control wraps to the input, and Tab from the input returns to the close button (results are excluded via tabindex)",
             trap1["focus"] == "searchInput" and trap1["hidden"] is False and trap2["focus"] == "searchClose" and trap2["hidden"] is False, [trap1, trap2])
    cdp.key("Escape", "Escape", 27)
    time.sleep(0.2)

    # index sanity + playground page search
    idx = cdp.evaluate("import('./js/lessons.js').then((m) => { const i = m.buildSearchIndex(); return { n: i.length, types: i.reduce((a, x) => { a[x.type] = (a[x.type] || 0) + 1; return a; }, {}) }; })", await_promise=True)
    ck.check("search index covers 15 lessons, 91 steps and both practice pages (108 entries)", idx["n"] == 108 and idx["types"].get("Lesson") == 15 and idx["types"].get("Step") == 91 and idx["types"].get("Playground") == 1 and idx["types"].get("Drill") == 1, idx)
    cdp.evaluate("document.querySelector('#searchBtn').click(); true")
    cdp.wait_for("!document.querySelector('#searchOverlay').hidden", timeout=3)
    cdp.type_text("playground")
    okp = cdp.wait_for("[...document.querySelectorAll('.sr-badge')].some((e) => e.textContent === 'Playground')", timeout=4)
    titles = cdp.evaluate("[...document.querySelectorAll('.sr-item')].map((el) => el.querySelector('.sr-badge').textContent + ':' + el.querySelector('.sr-title').textContent)")
    ck.check("searching 'playground' surfaces the CPU Playground practice page with its badge", okp and any(t == "Playground:CPU Playground" for t in titles), titles)
    cdp.key("Escape", "Escape", 27)
    time.sleep(0.15)
    ck.check("no console errors in search checks", not cdp.take_errors(), cdp.errors)


def phase_playground(cdp, ck, shots):
    cdp.goto(f"{BASE}/?go=pg#/playground/cpu")
    ok = cdp.wait_for("!!(document.querySelector('#pgSource') && document.querySelector('#pgCpu .cpu') && document.querySelectorAll('.pg-mem-cell').length === 256)", timeout=8)
    init = cdp.evaluate(JS_PG_STATE)
    pg0 = cdp.evaluate("({ title: document.querySelector('#pgTitle').textContent, docTitle: document.title, presets: [...document.querySelectorAll('.pg-preset')].map((b) => b.textContent.trim()), pressed: [...document.querySelectorAll('.pg-preset')].map((b) => b.getAttribute('aria-pressed')), blurb: document.querySelector('#pgBlurb').textContent, src: document.querySelector('#pgSource').value, srcLabel: document.querySelector('#pgSource').getAttribute('aria-label'), gutter: document.querySelector('#pgGutter').textContent.split('\\n').length, isa: document.querySelectorAll('.pg-isa tbody tr').length, isaOps: [...document.querySelectorAll('.pg-isa tbody tr td:first-child')].map((e) => e.textContent.split(' ')[0]), current: (document.querySelector('#sidebar .practice-playground') || { getAttribute: () => '' }).getAttribute('aria-current'), errorsHidden: document.querySelector('#pgErrors').hidden, focusTitle: document.querySelector('#pgTitle').getAttribute('tabindex'), h1Size: parseFloat(getComputedStyle(document.querySelector('#pgTitle')).fontSize), chips: [...document.querySelectorAll('.page-top .meta-chip')].map((e) => e.textContent.trim()) })")
    ck.check("playground loads: title, 3 presets (first pressed), editor populated, 10-line gutter, 11-row ISA table, 256-cell memory, CPU floor plan",
             ok and pg0["title"] == "CPU Playground" and pg0["docTitle"].startswith("CPU Playground") and pg0["presets"] == ["Count to 10", "Double a number", "Copy a memory block"] and pg0["pressed"] == ["true", "false", "false"]
             and "adds 1 ten times" in pg0["blurb"] and "MOV R0, 0" in pg0["src"] and pg0["srcLabel"] == "Assembly source code" and pg0["gutter"] == len(pg0["src"].split("\n"))
             and pg0["isa"] == 11 and set(pg0["isaOps"]) == {"MOV", "LOAD", "STORE", "ADD", "SUB", "MUL", "JMP", "JZ", "HALT"} and pg0["current"] == "page" and pg0["errorsHidden"] and pg0["focusTitle"] == "-1", pg0)
    ck.check("initial machine state: phase IDLE, 0 steps, PC 0, Z 0, registers 0, empty memory, empty log placeholder, Pause disabled",
             init["phase"] == "IDLE" and init["steps"] == "0" and init["pc"] == "0" and init["z"] == "0" and init["regs"] == ["0", "0", "0", "0"] and init["memCount"] == 256 and init["memNonZero"] == 0
             and init["logEmpty"] and init["pauseDisabled"] is True and init["runDisabled"] is False and init["stepDisabled"] is False and "Loaded “Count to 10” — 9 instructions" in init["msg"] and init["msgOk"], init)

    # --- Step: fetch → decode → execute with phase highlight
    cdp.evaluate("window.__phases = []; (() => { const el = document.querySelector('#pgStatPhase'); new MutationObserver(() => window.__phases.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); })(); true")
    cdp.evaluate("document.querySelector('#pgStep').click(); true")
    stepped = cdp.wait_for("document.querySelector('#pgStatSteps').textContent === '1' && document.querySelector('#pgStep').disabled === false", timeout=6)
    phases = cdp.evaluate("window.__phases")
    s1 = cdp.evaluate(JS_PG_STATE)
    ck.check("Step runs fetch → decode → execute (phase highlight passes FETCH, DECODE, EXECUTE)", stepped and phases == ["FETCH", "DECODE", "EXECUTE"], phases)
    ck.check("after one Step: steps 1, PC 1, phase EXECUTE, IR shows MOV R0, 0, one log line for cycle #001, Z set",
             s1["steps"] == "1" and s1["pc"] == "1" and s1["phase"] == "EXECUTE" and s1["ir"] == "MOV R0, 0" and s1["logCount"] == 1 and s1["logFirst"] == "#001 FETCH [0] MOV R0, 0 → DECODE → EXECUTE R0 = 0" and s1["z"] == "1" and s1["on"] == ["regs"], {k: s1[k] for k in ("steps", "pc", "phase", "ir", "logCount", "logFirst", "z", "on")})
    for n in (2, 3, 4):
        cdp.evaluate("document.querySelector('#pgStep').click(); true")
        if not cdp.wait_for(f"document.querySelector('#pgStatSteps').textContent === '{n}' && document.querySelector('#pgStep').disabled === false", timeout=6):
            ck.check(f"Step reaches cycle {n}", False, cdp.evaluate(JS_PG_STATE))
            return
    s4 = cdp.evaluate(JS_PG_STATE)
    ck.check("after four Steps (MOV, MOV, MOV, ADD): PC 4, R0 1, R1 1, R2 10, ALU highlighted, log has four lines ending with 'R0 = 0 + 1 = 1'",
             s4["steps"] == "4" and s4["pc"] == "4" and s4["regs"] == ["1", "1", "10", "0"] and s4["z"] == "0" and s4["logCount"] == 4
             and "ADD R0, R1" in s4["logLast"] and "R0 = 0 + 1 = 1" in s4["logLast"] and "regs" in s4["on"] and "alu" in s4["on"], {k: s4[k] for k in ("steps", "pc", "regs", "z", "logCount", "logLast", "on")})

    # --- Run, Pause, resume to HALT
    set_pg_speed(cdp, 2)
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    time.sleep(0.12)
    running = cdp.evaluate(JS_PG_STATE)
    ck.check("Run starts: Pause enabled, Run and Step disabled while running, status reads Running…", running["pauseDisabled"] is False and running["runDisabled"] is True and running["stepDisabled"] is True and running["msg"].startswith("Running"), {k: running[k] for k in ("pauseDisabled", "runDisabled", "stepDisabled", "msg")})
    cdp.wait_for("parseInt(document.querySelector('#pgStatSteps').textContent, 10) >= 8", timeout=6)
    cdp.evaluate("document.querySelector('#pgPause').click(); true")
    time.sleep(0.2)
    paused = cdp.evaluate(JS_PG_STATE)
    time.sleep(0.35)
    paused2 = cdp.evaluate(JS_PG_STATE)
    ck.check("Pause stops the run mid-way (Step count frozen, status says Paused, Run re-enabled, Pause disabled)",
             paused["msg"].startswith("Paused") and paused["steps"] == paused2["steps"] and 8 <= int(paused["steps"]) < 44 and paused["runDisabled"] is False and paused["pauseDisabled"] is True and paused["stepDisabled"] is False, [paused["msg"], paused["steps"], paused2["steps"]])
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    halted = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('HALT') === 0 && document.querySelector('#pgStatSteps').textContent === '44'", timeout=20)
    end = cdp.evaluate(JS_PG_STATE)
    ck.check("Run reaches HALT in 44 steps: PC 8, R0 10, R1 1, R2 0, Z 1, phase HALTED",
             halted and end["steps"] == "44" and end["pc"] == "8" and end["regs"] == ["10", "1", "0", "0"] and end["z"] == "1" and end["phase"] == "HALTED" and end["msg"] == "HALT — stopped after 44 steps." and end["msgOk"], end)
    ck.check("HALT: mem[0] shows 0A (non-zero), 44 log lines, last line is the HALT cycle, at rest on the control unit",
             end["cell0"]["text"] == "0A" and end["cell0"]["nz"] and end["logCount"] == 44 and end["logFirst"].startswith("#001 FETCH [0] MOV R0, 0") and "HALT" in end["logLast"] and "EXECUTE halted" in end["logLast"] and end["on"] == ["cu"] and end["phaseNote"].startswith("HALT"), {k: end[k] for k in ("cell0", "logCount", "logFirst", "logLast", "on", "phaseNote")})
    ck.check("after HALT the controls are ready again (Run and Step enabled, Pause disabled)", end["runDisabled"] is False and end["pauseDisabled"] is True and end["stepDisabled"] is False, {k: end[k] for k in ("runDisabled", "pauseDisabled", "stepDisabled")})

    cdp.evaluate("document.querySelector('#pgStep').click(); true")
    time.sleep(0.35)
    dead = cdp.evaluate(JS_PG_STATE)
    ck.check("Step on a halted machine does nothing and explains: 'The CPU is halted. Press Reset to run again.'", dead["steps"] == "44" and dead["msg"] == "The CPU is halted. Press Reset to run again." and dead["logCount"] == 44, {k: dead[k] for k in ("steps", "msg", "logCount")})

    # --- Reset
    cdp.evaluate("document.querySelector('#pgReset').click(); true")
    time.sleep(0.25)
    rst = cdp.evaluate(JS_PG_STATE)
    ck.check("Reset returns to step 0, phase IDLE, PC 0, zeroed registers and memory, empty log; status confirms",
             rst["steps"] == "0" and rst["phase"] == "IDLE" and rst["pc"] == "0" and rst["regs"] == ["0", "0", "0", "0"] and rst["z"] == "0" and rst["memNonZero"] == 0 and rst["logEmpty"] and rst["msg"].startswith("Reset"), rst)

    # --- preset: Double a number
    cdp.evaluate("document.querySelector('.pg-preset[data-preset=\"double-a-number\"]').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgBlurb').textContent.indexOf('seeded with 7') !== -1 && document.querySelector('#pgStatSteps').textContent === '0'", timeout=4)
    dbl0 = cdp.evaluate("({ blurb: document.querySelector('#pgBlurb').textContent, src: document.querySelector('#pgSource').value, pressed: [...document.querySelectorAll('.pg-preset')].map((b) => b.getAttribute('aria-pressed')), gutter: document.querySelector('#pgGutter').textContent.split('\\n').length, msg: document.querySelector('#pgMsg').textContent, memNonZero: document.querySelectorAll('.pg-mem-cell.is-nonzero').length, cell0: (document.querySelector('.pg-mem-cell[data-addr=\"0\"]') || {}).textContent || '' })")
    ck.check("preset 'Double a number': source + blurb loaded, seed 7 visible at mem[0], 4 instructions, assembly announced",
             ok and "LOAD R1, [0]" in dbl0["src"] and dbl0["pressed"] == ["false", "true", "false"] and dbl0["gutter"] == len(dbl0["src"].split("\n")) and "4 instructions" in dbl0["msg"] and dbl0["memNonZero"] == 1 and dbl0["cell0"] == "07", dbl0)
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('HALT') === 0", timeout=10)
    dbl = cdp.evaluate(JS_PG_STATE)
    ck.check("preset 'Double a number' runs to HALT: 4 steps, R1 14, mem[1] = 0E with mem[0] still 07",
             ok and dbl["steps"] == "4" and dbl["regs"] == ["0", "14", "0", "0"] and dbl["z"] == "0" and dbl["cell1"]["text"] == "0E" and dbl["cell1"]["nz"] and dbl["cell0"]["text"] == "07" and dbl["z"] == "0", dbl)
    ck.check("'Double a number' log: LOAD, ADD (7 + 7 = 14), STORE mem[1] = 14, HALT", dbl["logCount"] == 4 and "LOAD R1, [0] → DECODE → EXECUTE R1 = mem[0] = 7" in dbl["logFirst"] and "R1 = 7 + 7 = 14" in cdp.evaluate("[...document.querySelectorAll('#pgLog .log-line')].map((e) => e.textContent).join(' | ')") and "mem[1] = 14" in cdp.evaluate("[...document.querySelectorAll('#pgLog .log-line')].map((e) => e.textContent).join(' | ')"), dbl["logFirst"])

    # --- preset: Copy a memory block (loop + indexed addressing)
    cdp.evaluate("document.querySelector('.pg-preset[data-preset=\"copy-a-block\"]').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgBlurb').textContent.indexOf('mem[252..255]') !== -1 && document.querySelector('#pgStatSteps').textContent === '0'", timeout=4)
    copy0 = cdp.evaluate("({ blurb: document.querySelector('#pgBlurb').textContent, msg: document.querySelector('#pgMsg').textContent, src: document.querySelector('#pgSource').value })")
    ck.check("preset 'Copy a memory block': loop source loaded (10 instructions), seeds 11/22/33/44 in mem[0..3]",
             ok and "LOAD R0, [R1]" in copy0["src"] and "10 instructions" in copy0["msg"] and cdp.evaluate("['0','1','2','3'].map((a) => document.querySelector('.pg-mem-cell[data-addr=\"' + a + '\"]').textContent).join(',')") == "0B,16,21,2C", copy0)
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('HALT') === 0 && document.querySelector('#pgStatSteps').textContent === '27'", timeout=15)
    cp = cdp.evaluate(JS_PG_STATE)
    ck.check("preset 'Copy a memory block' runs to HALT: 27 steps, 44 bytes copied to mem[252..255], loop counter wrapped to 0 (Z=1)",
             ok and cp["steps"] == "27" and cp["regs"] == ["44", "4", "0", "1"] and cp["z"] == "1" and cp["cell252"]["text"] == "0B" and cp["cell253"]["text"] == "16" and cp["cell254"]["text"] == "21" and cp["cell255"]["text"] == "2C"
             and all(cp[k]["nz"] for k in ("cell0", "cell1", "cell252", "cell253", "cell254", "cell255")) and cp["logCount"] == 27, {k: cp[k] for k in ("steps", "regs", "z", "cell252", "cell253", "cell254", "cell255", "logCount")})

    # Reset restores the preset's seed memory
    cdp.evaluate("document.querySelector('#pgReset').click(); true")
    time.sleep(0.25)
    rr = cdp.evaluate("({ memNonZero: document.querySelectorAll('.pg-mem-cell.is-nonzero').length, cells: ['0','1','2','3','252','255'].map((a) => document.querySelector('.pg-mem-cell[data-addr=\"' + a + '\"]').textContent).join(','), msg: document.querySelector('#pgMsg').textContent, steps: document.querySelector('#pgStatSteps').textContent })")
    ck.check("Reset restores the preset's seed memory (0B 16 21 2C at mem[0..3]; destination cleared) and step count", rr["steps"] == "0" and rr["memNonZero"] == 4 and rr["cells"] == "0B,16,21,2C,00,00" and rr["msg"].startswith("Reset"), rr)

    # mid-run screenshot
    set_pg_speed(cdp, 1)
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    mid = cdp.wait_for("(() => { const n = parseInt(document.querySelector('#pgStatSteps').textContent, 10); return n >= 8 && n <= 22 && document.querySelector('#pgStatPhase').textContent === 'EXECUTE'; })()", timeout=8)
    if shots and mid:
        # Frame the machine card (CPU floor plan, live 256-cell memory grid, event log) for the shot.
        cdp.evaluate("(() => { document.documentElement.style.scrollBehavior = 'auto'; const card = document.querySelector('#pgMachineTitle').closest('.pg-card'); window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - 72); return true; })()")
        time.sleep(0.06)
        cdp.screenshot("10-playground.png", shots)
        cdp.evaluate("document.documentElement.style.scrollBehavior = ''; true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('HALT') === 0 && document.querySelector('#pgStatSteps').textContent === '27'", timeout=15)
    ck.check("mid-run screenshot taken during the copy loop and the run still reaches HALT (27 steps)", ok and (mid or not shots), cdp.evaluate("document.querySelector('#pgMsg').textContent"))

    # --- invalid programs are rejected cleanly
    set_pg_source(cdp, "MOV R1, 500\nFROB R1, 2\nSTORE [300], R1\nHALT")
    cdp.evaluate("document.querySelector('#pgAssemble').click(); true")
    failed = cdp.wait_for("!document.querySelector('#pgErrors').hidden", timeout=4)
    err = cdp.evaluate("({ hidden: document.querySelector('#pgErrors').hidden, items: [...document.querySelectorAll('#pgErrors li')].map((li) => li.textContent), title: (document.querySelector('.pg-errors-title') || {}).textContent || '', msg: document.querySelector('#pgMsg').textContent, msgError: document.querySelector('#pgMsg').classList.contains('is-error'), invalid: document.querySelector('#pgSource').getAttribute('aria-invalid'), cls: document.querySelector('#pgEditor').classList.contains('is-invalid'), steps: document.querySelector('#pgStatSteps').textContent, logCount: document.querySelectorAll('#pgLog .log-line').length, role: document.querySelector('#pgErrors').getAttribute('role') })")
    ck.check("invalid program: three inline errors with line numbers (bad immediate, unknown opcode, out-of-range address), aria-invalid set, machine state untouched",
             failed and len(err["items"]) == 3 and "line 1" in err["items"][0] and "out of range (0–255)" in err["items"][0] and "line 2" in err["items"][1] and 'Unknown instruction "FROB"' in err["items"][1]
             and "line 3" in err["items"][2] and "Address 300 is out of range" in err["items"][2] and "3 errors — nothing was assembled" in err["title"]
             and "3 errors" in err["msg"] and err["msgError"] and err["invalid"] == "true" and err["cls"] and err["steps"] == "27" and err["logCount"] == 27 and err["role"] == "alert", err)
    cdp.evaluate("document.querySelector('#pgStep').click(); true")
    time.sleep(0.45)
    err2 = cdp.evaluate("({ steps: document.querySelector('#pgStatSteps').textContent, items: document.querySelectorAll('#pgErrors li').length, hidden: document.querySelector('#pgErrors').hidden })")
    ck.check("pressing Step with a broken program re-validates instead of running stale code (errors stay, no step executed)", err2["steps"] == "27" and err2["items"] == 3 and err2["hidden"] is False, err2)

    # fixing the source clears the errors; Step then assembles and restarts by itself
    fixed = "MOV R0, 7\nADD R0, R0\nSTORE [5], R0\nHALT"
    set_pg_source(cdp, fixed)
    time.sleep(0.15)
    cleared = cdp.evaluate("({ hidden: document.querySelector('#pgErrors').hidden, invalid: document.querySelector('#pgSource').getAttribute('aria-invalid'), cls: document.querySelector('#pgEditor').classList.contains('is-invalid') })")
    ck.check("editing the source clears the stale error list and aria-invalid", cleared["hidden"] is True and cleared["invalid"] == "false" and cleared["cls"] is False, cleared)
    cdp.evaluate("document.querySelector('#pgStep').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgStatSteps').textContent === '1' && document.querySelector('#pgStep').disabled === false", timeout=6)
    fp = cdp.evaluate(JS_PG_STATE)
    ck.check("Step on a dirty editor assembles + resets first, then executes cycle 1 of the new program (MOV R0, 7)", ok and fp["pc"] == "1" and fp["logCount"] == 1 and fp["logFirst"] == "#001 FETCH [0] MOV R0, 7 → DECODE → EXECUTE R0 = 7", {k: fp[k] for k in ("steps", "pc", "logCount", "logFirst")})
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('HALT') === 0 && document.querySelector('#pgStatSteps').textContent === '4'", timeout=8)
    fp2 = cdp.evaluate(JS_PG_STATE)
    ck.check("new program runs to HALT: 4 steps, R0 = 14 (7 + 7), mem[5] = 0E", ok and fp2["regs"][0] == "14" and fp2["cell5"]["text"] == "0E" and fp2["cell5"]["nz"] and fp2["logCount"] == 4, {k: fp2[k] for k in ("steps", "regs", "cell5", "logCount")})

    # Ctrl+Enter in the textarea assembles; labels, comments and hex work in the editor
    hex_src = "start: mov r0, 0x0a ; ten\n  add r0, r0\n  store [5], r0\n  halt\n"
    set_pg_source(cdp, hex_src)
    cdp.evaluate("document.querySelector('#pgSource').focus(); document.querySelector('#pgSource').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true })); true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('Assembled 4 instructions') === 0 && document.querySelector('#pgStatSteps').textContent === '0'", timeout=4)
    ck.check("Ctrl+Enter in the editor assembles: labels, comments, hex immediates and lowercase mnemonics accepted (4 instructions, reset to step 0)", ok, cdp.evaluate("document.querySelector('#pgMsg').textContent"))
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('HALT') === 0 && document.querySelector('#pgStatSteps').textContent === '4'", timeout=8)
    hx = cdp.evaluate(JS_PG_STATE)
    ck.check("hex/label program runs to HALT: R0 = 20 (0x0A doubled), mem[5] = 14", ok and hx["regs"][0] == "20" and hx["cell5"]["text"] == "14" and hx["logFirst"] == "#001 FETCH [0] MOV R0, 10 → DECODE → EXECUTE R0 = 10", {k: hx[k] for k in ("steps", "regs", "cell5", "logFirst")})

    # --- infinite loop hits the step cap with the message
    set_pg_source(cdp, "loop:\n  JMP loop\n")
    cdp.evaluate("document.querySelector('#pgAssemble').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgMsg').textContent.indexOf('Assembled 1 instruction') === 0", timeout=4)
    set_pg_speed(cdp, 2)
    cdp.evaluate("document.querySelector('#pgRun').click(); true")
    capped = cdp.wait_for(f"document.querySelector('#pgMsg').textContent === {q(LIMIT_MESSAGE)} && document.querySelector('#pgStatSteps').textContent === '2000'", timeout=30)
    cap = cdp.evaluate(JS_PG_STATE)
    ck.check("infinite loop: stops at the 2,000-step cap with 'Step limit reached — infinite loop?' (error tone), phase HALTED",
             ok and capped and cap["steps"] == "2000" and cap["phase"] == "HALTED" and cap["msg"] == LIMIT_MESSAGE and cap["msgError"] and cap["runDisabled"] is False and cap["pauseDisabled"] is True, {k: cap[k] for k in ("steps", "phase", "msg", "msgError", "runDisabled", "pauseDisabled")})
    ck.check("infinite loop: the event log is capped at 160 lines, ending on the JMP cycle", cap["logCount"] == 160 and "JMP 0" in cap["logLast"] and cap["logLast"].startswith("#2000 FETCH [0]"), [cap["logCount"], cap["logLast"]])
    cdp.evaluate("document.querySelector('#pgReset').click(); true")
    time.sleep(0.25)

    # keyboard: Enter on the focused Step button steps the machine
    cdp.evaluate("document.querySelector('#pgStep').focus(); true")
    cdp.cmd("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13, "nativeVirtualKeyCode": 13, "text": "\r", "unmodifiedText": "\r"})
    cdp.cmd("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13, "nativeVirtualKeyCode": 13})
    ok = cdp.wait_for("document.querySelector('#pgStatSteps').textContent === '1' && document.querySelector('#pgStep').disabled === false", timeout=6)
    ck.check("keyboard: focusing the Step button and pressing Enter executes one cycle", ok, cdp.evaluate("document.querySelector('#pgStatSteps').textContent"))

    overflow = cdp.evaluate("({ sw: document.documentElement.scrollWidth, w: window.innerWidth })")
    ck.check("playground at 1440px has no horizontal page overflow", overflow["sw"] <= overflow["w"] + 1, overflow)
    ck.check("no console errors in playground checks", not cdp.take_errors(), cdp.errors)


def phase_drill(cdp, ck, shots):
    cdp.goto(f"{BASE}/?go=drill#/drill/intuition")
    ok = cdp.wait_for("!!(document.querySelector('.drill-card') && document.querySelector('#drillNext'))", timeout=8)
    first = cdp.evaluate("({ pageTitle: document.querySelector('#drillPageTitle').textContent, title: document.title, clones: [...document.querySelectorAll('.opt')].map((o) => o.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40)), opts: document.querySelectorAll('.opt').length, nextDisabled: document.querySelector('#drillNext').disabled, prevDisabled: document.querySelector('#drillPrev').disabled, count: document.querySelector('#drillCount').textContent, topic: document.querySelector('.drill-topic').textContent, stem: document.querySelector('#drillTitle').textContent, best: document.querySelector('#drillBestChip').textContent, current: (document.querySelector('#sidebar .practice-drill') || { getAttribute: () => '' }).getAttribute('aria-current'), progress: document.querySelector('.drill-progress').getAttribute('aria-valuenow') })")
    ck.check("drill loads scenario 1 of 8: point of the binary question, four options, Next/Previous disabled until answered, best 0 / 8, sidebar current",
             ok and first["pageTitle"] == "Machine Intuition Drill" and first["title"].startswith("Machine Intuition Drill") and first["opts"] == 4 and first["nextDisabled"] and first["prevDisabled"]
             and first["count"] == "Scenario 1 of 8" and first["topic"] == "Binary" and "1011" in first["stem"] and first["best"] == "Best: 0 / 8" and first["current"] == "page" and first["progress"] == "0", first)

    picks = [0, 1, 2, 0, 0, 1, 0, 0]
    want_labels = ["Best", "Acceptable", "Weak", "Best", "Best", "Weak", "Best", "Best"]
    want_results = []
    for i in range(8):
        want = f"Scenario {i + 1} of 8"
        ready = cdp.wait_for(f"document.querySelector('#drillCount') && document.querySelector('#drillCount').textContent === {q(want)}", timeout=6)
        if not ready:
            ck.check(f"drill: scenario {i + 1} shown", False, cdp.evaluate("document.querySelector('#drillCount') ? document.querySelector('#drillCount').textContent : 'no drill card'"))
            return
        opts_before = cdp.evaluate("document.querySelectorAll('.opt.is-answered').length")
        cdp.evaluate(f"document.querySelectorAll('.opt')[{picks[i]}].click(); true")
        fb_ok = cdp.wait_for("document.querySelector('.feedback') && document.querySelectorAll('.opt.is-answered').length === 4 && document.querySelector('#drillNext').disabled === false", timeout=4)
        fb = cdp.evaluate("({ chosen: document.querySelectorAll('.opt.is-chosen').length, chosenLabel: document.querySelector('.opt.is-chosen .opt-verdict') ? document.querySelector('.opt.is-chosen .opt-verdict').textContent : '', verdict: document.querySelector('.verdict-pill').textContent, line: document.querySelector('.verdict-line').textContent, bestLabels: document.querySelectorAll('.opt.v-best').length, locked: document.querySelectorAll('.opt.is-locked').length, disabledAttr: [...document.querySelectorAll('.opt')].filter((o) => o.getAttribute('aria-disabled') === 'true').length, notes: document.querySelectorAll('.verdict-note').length, why: document.querySelector('.why').textContent.length, whyHead: document.querySelector('.why b').textContent, note: document.querySelector('.verdict-note').textContent.length, next: document.querySelector('#drillNext').textContent.trim(), focus: document.activeElement.id, pills: document.querySelector('.drill-progress').getAttribute('aria-valuenow') })")
        ok_fb = (fb_ok and opts_before == 0 and fb["chosen"] == 1 and fb["chosenLabel"] == want_labels[i] and fb["verdict"] == f"Your pick: {want_labels[i]}" and fb["bestLabels"] == 1 and fb["locked"] == 4 and fb["disabledAttr"] == 4
                 and fb["why"] > 120 and fb["whyHead"] == "Model answer" and fb["note"] > 40 and fb["notes"] == (1 if want_labels[i] == "Best" else 2) and fb["focus"] == "drillNext" and fb["pills"] == str(i + 1))
        want_results.append((want, ok_fb, fb))
        if i == 0:
            # after answering, every option locks and a second click cannot change the answer
            before = cdp.evaluate("document.querySelector('.opt.is-chosen').textContent")
            cdp.evaluate("document.querySelectorAll('.opt')[2].click(); true")
            time.sleep(0.15)
            after = cdp.evaluate("document.querySelector('.opt.is-chosen').textContent")
            ck.check("drill: after answering, all options lock and a second click cannot change the answer", before == after and cdp.evaluate("document.querySelectorAll('.opt.is-chosen').length") == 1, (before[:60], after[:60]))
        if shots and i == 2:
            time.sleep(0.35)
            cdp.screenshot("11-drill.png", shots)
        cdp.evaluate("document.querySelector('#drillNext').click(); true")
        time.sleep(0.25)

    ck.check("drill: each of the 8 scenarios gives instant Best / Acceptable / Weak feedback with option notes and a model answer", all(r[1] for r in want_results), [r for r in want_results if not r[1]][:2])

    end_ok = cdp.wait_for("!!(document.querySelector('.drill-end') && document.querySelector('.drill-score'))", timeout=6)
    end = cdp.evaluate("({ score: document.querySelector('.drill-score').textContent.replace(/\\s+/g, ' ').trim(), aria: document.querySelector('.drill-score').getAttribute('aria-label'), h2: document.querySelector('.drill-end h2').textContent, para: document.querySelector('.drill-summary').textContent, review: document.querySelectorAll('.drill-review li').length, good: document.querySelectorAll('.rv-mark.tone-good').length, warn: document.querySelectorAll('.rv-mark.tone-warn').length, bad: document.querySelectorAll('.rv-mark.tone-bad').length, bestLine: document.querySelector('.drill-best-line').textContent, stored: JSON.parse(localStorage.getItem('cf:progress:v1') || '{}').drillBest, chips: document.querySelector('#drillBestChip').textContent, focus: document.activeElement.id, links: [...document.querySelectorAll('.drill-end-actions a')].map((a) => a.getAttribute('href')), again: !!document.querySelector('#drillAgain') })")
    ck.check("drill end screen: 5.5 / 8 (five best, one acceptable, two weak), persisted best, 8 review rows, focus on the heading",
             end_ok and end["score"] == "5.5 / 8" and end["aria"] == "Score: 5.5 out of 8" and end["review"] == 8 and end["good"] == 5 and end["warn"] == 1 and end["bad"] == 2
             and end["stored"] == 5.5 and "5.5 / 8" in end["bestLine"] and end["chips"] == "Best: 5.5 / 8" and end["focus"] == "drillEndTitle" and end["links"] == ["#/playground/cpu"] and end["again"], end)
    ck.check("drill end summary mentions the best pick count and the headline matches the score band", "5 best picks" in end["para"] and "1 acceptable" in end["para"] and "2 weak" in end["para"] and end["h2"] == "Solid instincts — a couple of close calls.", [end["para"], end["h2"]])

    # persistence of the best score across reload
    cdp.reload()
    okr = cdp.wait_for("!!(document.querySelector('#drillBestChip') && document.querySelector('.drill-card'))", timeout=8)
    ck.check("drill best score persists across reload and a fresh run starts at scenario 1",
             okr and cdp.evaluate("document.querySelector('#drillBestChip').textContent") == "Best: 5.5 / 8" and cdp.evaluate("document.querySelector('#drillCount').textContent") == "Scenario 1 of 8" and cdp.evaluate("document.querySelectorAll('.opt.is-answered').length") == 0,
             cdp.evaluate("document.querySelector('#drillBestChip').textContent"))

    # Previous keeps an answered scenario's state
    cdp.evaluate("document.querySelectorAll('.opt')[0].click(); true")
    cdp.wait_for("document.querySelector('.feedback') !== null", timeout=3)
    cdp.evaluate("document.querySelector('#drillNext').click(); true")
    cdp.wait_for("document.querySelector('#drillCount').textContent === 'Scenario 2 of 8'", timeout=4)
    cdp.evaluate("document.querySelector('#drillPrev').click(); true")
    cdp.wait_for("document.querySelector('#drillCount').textContent === 'Scenario 1 of 8'", timeout=4)
    back = cdp.evaluate("({ answered: document.querySelectorAll('.opt.is-answered').length, chosen: document.querySelectorAll('.opt.is-chosen').length, feedback: !!document.querySelector('.feedback'), locked: document.querySelectorAll('.opt.is-locked').length, nextDisabled: document.querySelector('#drillNext').disabled, verdict: document.querySelector('.verdict-pill').textContent, focus: document.activeElement.id, bestLabels: document.querySelectorAll('.opt.v-best').length })")
    ck.check("drill: Previous keeps an answered scenario's state (the Best pick, its feedback, Next enabled) and focuses the question",
             back["answered"] == 4 and back["chosen"] == 1 and back["feedback"] and back["locked"] == 4 and back["nextDisabled"] is False and back["verdict"] == "Your pick: Best" and back["focus"] == "drillTitle" and back["bestLabels"] == 1, back)
    cdp.evaluate("document.querySelector('#drillNext').click(); true")
    cdp.wait_for("document.querySelector('#drillCount').textContent === 'Scenario 2 of 8'", timeout=4)

    # finish the remaining 7 with the first option every time (all best) → 8 / 8
    for i in range(1, 8):
        cdp.wait_for(f"document.querySelector('#drillCount').textContent === 'Scenario {i + 1} of 8'", timeout=4)
        cdp.evaluate("document.querySelector('.opt:not(.is-answered)').click(); true")
        cdp.wait_for("document.querySelector('.feedback') !== null", timeout=4)
        cdp.evaluate("document.querySelector('#drillNext').click(); true")
        time.sleep(0.25)
    end2 = cdp.wait_for("document.querySelector('.drill-end') !== null", timeout=6)
    again = cdp.evaluate("({ best: JSON.parse(localStorage.getItem('cf:progress:v1') || '{}').drillBest, chip: document.querySelector('#drillBestChip').textContent, score: document.querySelector('.drill-score').textContent.replace(/\\s+/g, ' ').trim(), h2: document.querySelector('.drill-end h2').textContent, good: document.querySelectorAll('.rv-mark.tone-good').length })")
    ck.check("a perfect run scores 8 / 8, updates the persisted best, and the end screen celebrates it", end2 and again["score"] == "8 / 8" and again["best"] == 8 and again["chip"] == "Best: 8 / 8" and again["good"] == 8 and again["h2"] == "Your intuition matches the machine.", again)
    cdp.evaluate("document.querySelector('#drillAgain').click(); true")
    again_ok = cdp.wait_for("document.querySelector('#drillCount') && document.querySelector('#drillCount').textContent === 'Scenario 1 of 8' && document.querySelectorAll('.opt').length === 4 && document.querySelectorAll('.opt.is-answered').length === 0", timeout=4)
    af = cdp.evaluate("({ best: document.querySelector('#drillBestChip').textContent, stored: JSON.parse(localStorage.getItem('cf:progress:v1') || '{}').drillBest, focusFirst: document.activeElement.classList.contains('opt'), progress: document.querySelector('.drill-progress').getAttribute('aria-valuenow') })")
    ck.check("'Try again' restarts at scenario 1 with clean options and focuses the first one while the best score stays recorded",
             again_ok and af["best"] == "Best: 8 / 8" and af["stored"] == 8 and af["focusFirst"] and af["progress"] == "0", af)
    ck.check("no console errors in drill checks", not cdp.take_errors(), cdp.errors)


def phase_mobile(cdp, ck, shots):
    lessons = cdp.evaluate("import('./js/lessons.js').then((m) => m.LESSONS.map((l) => ({ id: l.id, steps: l.steps.map((s) => s.title) })))", await_promise=True)
    cdp.metrics(390, 844, mobile=True)
    cdp.goto(f"{BASE}/?go=mobile#/lesson/binary-numbers/2")
    ok = cdp.wait_for(step_ready_expr(2, 6, "Counting with light switches"), timeout=10)
    mob = cdp.evaluate(r"""
    ({
      w: window.innerWidth, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth,
      menuShown: getComputedStyle(document.querySelector('#menuBtn')).display !== 'none',
      sidebarPos: getComputedStyle(document.querySelector('#sidebar')).position,
      playerCols: getComputedStyle(document.querySelector('.player')).gridTemplateColumns.split(' ').length,
      stageW: Math.round(document.querySelector('#stage').getBoundingClientRect().width),
      stageH: Math.round(document.querySelector('#stage').getBoundingClientRect().height),
      h1: parseFloat(getComputedStyle(document.querySelector('#lessonTitle')).fontSize),
      body: parseFloat(getComputedStyle(document.querySelector('#stepBody')).fontSize),
      stripOverflowX: getComputedStyle(document.querySelector('#stepStrip')).overflowX,
      searchLabelShown: getComputedStyle(document.querySelector('.search-trigger .search-label') || document.querySelector('.search-trigger')).display,
      topbarW: Math.round(document.querySelector('.topbar').getBoundingClientRect().width),
      bitW: Math.round(document.querySelector('.bit').getBoundingClientRect().width),
      viewRight: Math.round(Math.max(...[...document.querySelectorAll('#stageViews .view')].map((e) => e.getBoundingClientRect().right))),
      role: document.querySelector('#stage').getAttribute('role'),
    })
    """)
    ck.check("mobile 390×844: no horizontal overflow, single-column player, compact topbar, menu button shown, sidebar fixed",
             ok and mob["w"] == 390 and mob["sw"] <= 391 and mob["bsw"] <= 391 and mob["menuShown"] and mob["sidebarPos"] == "fixed" and mob["playerCols"] == 1 and mob["topbarW"] == 390, mob)
    ck.check("mobile: stage stays legible (≥300px wide and tall), h1 ≥ 28px, body ≥ 15px, step strip scrolls in its own row, bits fit",
             mob["stageW"] >= 300 and mob["stageH"] >= 300 and mob["h1"] >= 28 and mob["body"] >= 15 and mob["stripOverflowX"] == "auto" and mob["bitW"] >= 28 and mob["viewRight"] <= 391, mob)

    # interactive bits work by touch/click at 390
    cdp.evaluate("document.querySelector('#stageViews button.bit[data-bit=\"0\"]').click(); true")
    time.sleep(0.2)
    bent = cdp.evaluate("({ chips: [...document.querySelectorAll('#stageViews .chip')].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()), pressed: [...document.querySelectorAll('#stageViews button.bit')].map((b) => b.getAttribute('aria-pressed')), role: document.querySelector('#stage').getAttribute('role') })")
    ck.check("mobile: tapping the left-hand bit flips 101 → 001 (DEC 1 / 0x1), aria-pressed updates, stage stays role=group", norm(bent["chips"]) == ["DEC1", "HEX0x1", "BITS3"] and bent["pressed"] == ["false", "false", "true"] and bent["role"] == "group", bent)
    cdp.evaluate("document.querySelector('#stageViews button.bit[data-bit=\"0\"]').click(); true")
    time.sleep(0.2)
    if shots:
        time.sleep(0.35)
        cdp.screenshot("13-mobile.png", shots)

    # drawer
    cdp.evaluate("document.querySelector('#menuBtn').click(); true")
    dr = cdp.wait_for("document.querySelector('#sidebar').classList.contains('is-open')", timeout=3)
    time.sleep(0.4)
    a11y = cdp.evaluate("({ open: document.querySelector('#sidebar').classList.contains('is-open'), hidden: document.querySelector('#backdrop').hidden, expanded: document.querySelector('#menuBtn').getAttribute('aria-expanded'), sw: document.documentElement.scrollWidth, right: Math.round(document.querySelector('#sidebar').getBoundingClientRect().right), left: Math.round(document.querySelector('#sidebar').getBoundingClientRect().left), w: Math.round(document.querySelector('#sidebar').getBoundingClientRect().width), focusIn: document.querySelector('#sidebar').contains(document.activeElement), visible: getComputedStyle(document.querySelector('#sidebar')).visibility, bodyLocked: document.body.classList.contains('drawer-open') })")
    ck.check("mobile: menu button opens the off-canvas drawer with backdrop, focus inside, body scroll locked, no page overflow",
             dr and a11y["open"] and a11y["hidden"] is False and a11y["visible"] == "visible" and a11y["left"] == 0 and 260 <= a11y["w"] <= 320 and a11y["sw"] <= 392 and a11y["focusIn"] and a11y["expanded"] == "true" and a11y["bodyLocked"], a11y)
    cdp.key("Escape", "Escape", 27)
    time.sleep(0.3)
    closed = cdp.evaluate("({ open: document.querySelector('#sidebar').classList.contains('is-open'), hidden: document.querySelector('#backdrop').hidden, expanded: document.querySelector('#menuBtn').getAttribute('aria-expanded'), focus: document.activeElement.id, vis: getComputedStyle(document.querySelector('#sidebar')).visibility, locked: document.body.classList.contains('drawer-open') })")
    ck.check("mobile: Escape closes the drawer, hides the backdrop, unlocks body scroll and returns focus to the menu button",
             not closed["open"] and closed["hidden"] is True and closed["expanded"] == "false" and closed["focus"] == "menuBtn" and closed["vis"] == "hidden" and not closed["locked"], closed)

    # navigating from the drawer closes it and shows the lesson from the top
    cdp.evaluate("document.querySelector('#menuBtn').click(); true")
    time.sleep(0.35)
    cdp.evaluate("document.querySelector('.side-link[data-lesson=\"logic-gates\"]').click(); true")
    nav = cdp.wait_for("document.querySelector('#lessonTitle') && document.querySelector('#lessonTitle').textContent === 'From Transistors to Adders'", timeout=6)
    time.sleep(0.35)
    after = cdp.evaluate("({ open: document.querySelector('#sidebar').classList.contains('is-open'), hidden: document.querySelector('#backdrop').hidden, hash: location.hash, scrollY: window.scrollY, sw: document.documentElement.scrollWidth })")
    ck.check("mobile: choosing a lesson in the drawer navigates, closes the drawer, scrolls to top", nav and not after["open"] and after["hidden"] is True and after["hash"] == "#/lesson/logic-gates/1" and after["scrollY"] < 5 and after["sw"] <= 391, after)

    # every step at 390px: no horizontal page overflow
    offenders = []
    for lesson in lessons:
        n = len(lesson["steps"])
        for i in range(n):
            if not open_step(cdp, lesson["id"], i + 1, n, lesson["steps"][i], timeout=6):
                offenders.append(f"{lesson['id']}#{i + 1}: step did not render")
                continue
            over = cdp.evaluate(r"""
            ({ sw: document.documentElement.scrollWidth, w: window.innerWidth,
               bad: [...document.querySelectorAll('#stageViews .view, .step-panel, .stage-card, .step-strip, .meta-chips, .lesson-title, .quiz-card')]
                 .map((e) => [e.className.split(' ').slice(0, 3).join('.'), Math.round(e.getBoundingClientRect().right)])
                 .filter(([, r]) => r > window.innerWidth + 1) })
            """)
            if over["sw"] > over["w"] + 1 or over["bad"]:
                offenders.append(f"{lesson['id']}#{i + 1}: scrollWidth {over['sw']} > {over['w']}; offenders {over['bad'][:3]}")
    ck.check(f"mobile: all {sum(len(l['steps']) for l in lessons)} steps (15 lessons) render at 390px with no horizontal page overflow", not offenders, "; ".join(offenders[:8]))

    # playground at 390
    cdp.goto(f"{BASE}/?go=pgm#/playground/cpu")
    ok = cdp.wait_for("!!(document.querySelector('#pgSource') && document.querySelector('#pgCpu .cpu') && document.querySelectorAll('.pg-mem-cell').length === 256)", timeout=8)
    pgm = cdp.evaluate(r"""
    ({
      sw: document.documentElement.scrollWidth, w: window.innerWidth,
      srcW: Math.round(document.querySelector('#pgSource').getBoundingClientRect().width),
      cellW: Math.round(document.querySelector('.pg-mem-cell').getBoundingClientRect().width),
      cellH: Math.round(document.querySelector('.pg-mem-cell').getBoundingClientRect().height),
      memRight: Math.round(document.querySelector('#pgMem').getBoundingClientRect().right),
      gridCols: getComputedStyle(document.querySelector('.pg-grid')).gridTemplateColumns.split(' ').length,
      isaRight: Math.round(document.querySelector('.pg-isa').getBoundingClientRect().right),
      btnRight: Math.round(document.querySelector('#pgReset').getBoundingClientRect().right),
      controlCols: getComputedStyle(document.querySelector('.pg-controls')).flexWrap,
      cpuCols: getComputedStyle(document.querySelector('.cpu-grid')).gridTemplateColumns.split(' ').length,
      right: Math.round(Math.max(...[...document.querySelectorAll('.pg-card, .pg-panel')].map((e) => e.getBoundingClientRect().right))),
      logRight: Math.round(document.querySelector('#pgLog').getBoundingClientRect().right),
    })
    """)
    ck.check("mobile playground: single column, no overflow, 256-cell memory grid fits (cells ≥ 16px wide), editor usable (≥ 240px), controls wrap",
             ok and pgm["sw"] <= 391 and pgm["w"] == 390 and pgm["gridCols"] == 1 and pgm["srcW"] >= 240 and pgm["cellW"] >= 16 and pgm["cellH"] >= 18
             and pgm["memRight"] <= 391 and pgm["isaRight"] <= 391 and pgm["btnRight"] <= 391 and pgm["right"] <= 391 and pgm["cpuCols"] == 2, pgm)
    cdp.evaluate("document.querySelector('#pgStep').click(); true")
    ok = cdp.wait_for("document.querySelector('#pgStatSteps').textContent === '1' && document.querySelector('#pgStep').disabled === false", timeout=6)
    ck.check("mobile playground: Step works and the view still fits after a cycle", ok and cdp.evaluate("document.documentElement.scrollWidth") <= 391, cdp.evaluate("document.documentElement.scrollWidth"))

    # drill at 390
    cdp.goto(f"{BASE}/?go=drlm#/drill/intuition")
    ok = cdp.wait_for("!!(document.querySelector('.drill-card') && document.querySelector('.opt'))", timeout=8)
    drm = cdp.evaluate("({ sw: document.documentElement.scrollWidth, optW: Math.round(document.querySelector('.opt').getBoundingClientRect().width), cardRight: Math.round(document.querySelector('.drill-card').getBoundingClientRect().right), titleSize: parseFloat(getComputedStyle(document.querySelector('#drillTitle')).fontSize), h1: Math.round(document.querySelector('#drillPageTitle').getBoundingClientRect().right) })")
    ck.check("mobile drill: card and options fit 390px, question stays legible", ok and drm["sw"] <= 391 and drm["optW"] >= 300 and drm["cardRight"] <= 391 and drm["titleSize"] >= 17 and drm["h1"] <= 391, drm)
    cdp.evaluate("document.querySelectorAll('.opt')[0].click(); true")
    ok = cdp.wait_for("document.querySelector('.feedback') !== null", timeout=4)
    fb = cdp.evaluate("({ sw: document.documentElement.scrollWidth, verdict: document.querySelector('.verdict-pill').textContent, whyRight: Math.round(document.querySelector('.why').getBoundingClientRect().right), notes: document.querySelectorAll('.verdict-note').length })")
    ck.check("mobile drill: answering shows feedback (best pick) without overflow", ok and fb["sw"] <= 391 and fb["verdict"] == "Your pick: Best" and fb["whyRight"] <= 391 and fb["notes"] == 1, fb)
    ck.check("no console errors in mobile checks", not cdp.take_errors(), cdp.errors)

    cdp.metrics(1440, 900, mobile=False)
    time.sleep(0.25)


# ---------------------------------------------------------------------------
# environment + main


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_http(url, timeout=15):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as r:
                if r.status == 200:
                    return True
        except Exception:
            time.sleep(0.1)
    return False


def wait_json(url, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as r:
                return json.loads(r.read())
        except Exception:
            time.sleep(0.12)
    return None


BASE = ""


def main():
    global BASE
    parser = argparse.ArgumentParser(description="CDP-driven smoke test for Computer Fundamentals")
    parser.add_argument("--shots", action="store_true", help="also write QA screenshots into .qa/shots/")
    args = parser.parse_args()
    shots = args.shots
    ck = Checks()

    if not Path(CHROME_BIN).exists():
        print(f"FAIL  Chrome binary not found: {CHROME_BIN} (set CHROME_BIN)")
        return 2
    if not (ROOT / "index.html").exists():
        print(f"FAIL  index.html not found under {ROOT}")
        return 2

    http_port = free_port()
    cdp_port = free_port()
    profile = tempfile.mkdtemp(prefix="cf-smoke-profile-")
    server = None
    chrome = None
    client = None
    BASE = f"http://127.0.0.1:{http_port}"
    try:
        server = subprocess.Popen([sys.executable, "-m", "http.server", str(http_port), "--bind", "127.0.0.1"], cwd=str(ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if not wait_http(BASE + "/index.html"):
            print("FAIL  local HTTP server did not start")
            return 2
        chrome = subprocess.Popen(
            [CHROME_BIN, "--no-sandbox", "--disable-gpu", "--hide-scrollbars", f"--remote-debugging-port={cdp_port}", f"--user-data-dir={profile}",
             "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--disable-component-update",
             "--disable-sync", "--disable-default-apps", "--mute-audio", "--remote-allow-origins=*", "--window-size=1440,900", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        targets = wait_json(f"http://127.0.0.1:{cdp_port}/json/list")
        ws_url = None
        if targets:
            for t in targets:
                if t.get("type") == "page" and t.get("webSocketDebuggerUrl"):
                    ws_url = t["webSocketDebuggerUrl"]
                    break
        if not ws_url:
            print("FAIL  could not find a CDP page target")
            return 2
        client = CDP(ws_url)
        client.cmd("Page.enable")
        client.cmd("Runtime.enable")
        client.cmd("Log.enable")
        client.metrics(1440, 900, mobile=False)
        client.events.clear()

        print(f"Computer Fundamentals smoke test · {BASE} · chrome pid {chrome.pid} · shots={'on' if shots else 'off'}")
        ck.phase("home + shell", lambda: phase_home(client, ck, shots))
        ck.phase("every lesson, every step", lambda: phase_lessons(client, ck, shots))
        ck.phase("interactive bits, flow links, autoplay, fullscreen, a11y", lambda: phase_interactions(client, ck))
        ck.phase("deep links + not-found", lambda: phase_deeplink_and_notfound(client, ck))
        ck.phase("persistence: completion, theme, reset", lambda: phase_persistence(client, ck, shots))
        ck.phase("search", lambda: phase_search(client, ck))
        ck.phase("CPU playground", lambda: phase_playground(client, ck, shots))
        ck.phase("machine intuition drill", lambda: phase_drill(client, ck, shots))
        ck.phase("mobile 390×844", lambda: phase_mobile(client, ck, shots))

        leftover = client.take_errors()
        ck.check("zero console errors / exceptions across the whole run", not client.all_errors, client.all_errors[:6])
        if shots:
            wanted = ["01-bits.png", "02-logic-gates.png", "03-cpu-cycle.png", "04-machine-code.png", "05-caches.png", "06-latency-ladder.png",
                      "07-filesystems.png", "08-processes.png", "09-capstone.png", "10-playground.png", "11-drill.png", "12-desktop-dark.png", "13-mobile.png",
                      "lesson-encoding-data.png", "lesson-ram-and-addresses.png", "lesson-disks-and-ssds.png", "lesson-compiling-running.png",
                      "lesson-kernel-syscalls.png", "lesson-interrupts.png"]
            missing = [n for n in wanted if not (SHOTS_DIR / n).exists() or (SHOTS_DIR / n).stat().st_size < 5000]
            ck.check(f"all {len(wanted)} required screenshots written to .qa/shots/", not missing, ", ".join(missing))
            ck.check("12-desktop-dark.png differs from the light screenshot of the same lesson step", not missing and not ((SHOTS_DIR / "12-desktop-dark.png").read_bytes() == (SHOTS_DIR / "05-caches.png").read_bytes()))
        return 0 if ck.summary() else 1
    finally:
        if client is not None:
            client.close()
        if chrome is not None:
            try:
                chrome.terminate()
                chrome.wait(timeout=5)
            except Exception:
                try:
                    chrome.kill()
                except Exception:
                    pass
        if server is not None:
            try:
                server.terminate()
                server.wait(timeout=5)
            except Exception:
                try:
                    server.kill()
                except Exception:
                    pass
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
