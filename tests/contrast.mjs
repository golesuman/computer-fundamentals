#!/usr/bin/env node
// tests/contrast.mjs — WCAG 2.x contrast sweep over the tokens and text/background
// pairs used by Computer Fundamentals, in both themes.
//
// Reads the token blocks straight out of styles.css, composites translucent tints
// over the surface they sit on, and prints the ratio for every pair. Text pairs
// must reach 4.5:1, focus rings 3:1; ink-3 is decorative-only and is reported but
// exempt. Exits non-zero if any required pair fails.
//
// Usage: node tests/contrast.mjs            (sweep + exit code)
//        node tests/contrast.mjs --verbose  (also print passing rows)

import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const verbose = process.argv.includes('--verbose');

// ---------------------------------------------------------------------------
// token parsing

function block(selector) {
  const start = css.indexOf(selector + ' {');
  if (start === -1) throw new Error(`token block not found: ${selector}`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('\n}', open);
  return css.slice(open + 1, close);
}

function parseTokens(text) {
  const out = {};
  const re = /--([a-z0-9-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(text))) out[m[1]] = m[2].trim();
  return out;
}

const themes = {
  light: parseTokens(block(':root')),
  dark: parseTokens(block('html[data-theme="dark"]')),
};

// ---------------------------------------------------------------------------
// colour helpers (sRGB, WCAG relative luminance)

function parseColor(value) {
  const v = String(value).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(v);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return [r, g, b, 1];
  }
  m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) {
    const n = m[1];
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), 1];
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(v);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  throw new Error(`unsupported colour: ${value}`);
}

function token(theme, name, depth = 0) {
  const raw = themes[theme][name];
  if (raw === undefined) throw new Error(`unknown token --${name} in ${theme}`);
  const ref = /^var\(--([a-z0-9-]+)\)$/.exec(raw);
  if (ref) {
    if (depth > 5) throw new Error(`token cycle at --${name}`);
    return parseColor(token(theme, ref[1], depth + 1));
  }
  return parseColor(raw);
}

const over = (fg, bg) => {
  const a = fg[3];
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
};

function resolveBg(theme, bg) {
  if (typeof bg === 'string') return token(theme, bg);
  if (bg.tint) return over(token(theme, bg.tint), token(theme, bg.over));
  if (bg.mix) return over(parseColor(bg.mix[0]), token(theme, bg.mix[1]));
  throw new Error('bad background spec');
}

function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// ---------------------------------------------------------------------------
// every text/background pair the UI actually renders

const TEXT = 4.5; // body-size text (WCAG 1.4.3 AA)
const UI = 3.0;   // focus ring / non-text indicator (WCAG 1.4.11 AA)

const PAIRS = [
  // base text on neutral surfaces
  ['body text: ink on page bg', 'ink', 'bg', TEXT],
  ['body text: ink on surface', 'ink', 'surface', TEXT],
  ['ink on surface-2 (code gutter, memory cells, fact chips)', 'ink', 'surface-2', TEXT],
  ['ink inside code blocks (code bg)', 'ink', 'code-bg', TEXT],
  ['ink on diagram card bg (view bg)', 'ink', 'view-bg', TEXT],
  ['ink-2 labels / eyebrows on page bg', 'ink-2', 'bg', TEXT],
  ['ink-2 labels on surface (captions, chips, nav, step strip)', 'ink-2', 'surface', TEXT],
  ['ink-2 on surface-2 (cell hints, logs, inactive options text)', 'ink-2', 'surface-2', TEXT],
  ['ink-2 on code bg (log lines, placeholders)', 'ink-2', 'code-bg', TEXT],
  ['ink-2 on view bg (diagram captions, SVG labels, notes)', 'ink-2', 'view-bg', TEXT],
  ['ink-2 captions on stage bg', 'ink-2', 'stage-bg', TEXT],
  ['accent-text links on surface', 'accent-text', 'surface', TEXT],
  ['accent-text links / eyebrows on page bg', 'accent-text', 'bg', TEXT],
  ['accent-text on view bg (diagram highlights, flow links hover)', 'accent-text', 'view-bg', TEXT],
  ['accent-text on stage bg', 'accent-text', 'stage-bg', TEXT],

  // solid accent states
  ['accent-ink on accent (primary button, current step pill, flow now)', 'accent-ink', 'accent', TEXT],
  ['accent-ink on accent-hover (primary button hover)', 'accent-ink', 'accent-hover', TEXT],
  ['current step number: accent-ink on accent + 18% black overlay', 'accent-ink', { mix: ['rgba(0,0,0,0.18)', 'accent'] }, TEXT],

  // solid semantic fills used for small tags / checks
  ['on-ok on ok-solid (completed check box)', 'on-ok', 'ok-solid', TEXT],
  ['on-bad on bad-solid (filled bad tag)', 'on-bad', 'bad-solid', TEXT],

  // semantic text on plain surfaces
  ['ok-ink on surface (done checks, good verdict labels, HALT message)', 'ok-ink', 'surface', TEXT],
  ['warn-ink on surface (trade-off label, acceptable verdict)', 'warn-ink', 'surface', TEXT],
  ['bad-ink on surface (weak verdict, error messages)', 'bad-ink', 'surface', TEXT],

  // 8%–14% tints over the card surface (rows, pills, badges, chips, verdicts, memory flash)
  ['ink on accent-tint over surface (active nav item, selected result)', 'ink', { tint: 'accent-tint', over: 'surface' }, TEXT],
  ['ink-2 on accent-tint over surface (selected result snippet)', 'ink-2', { tint: 'accent-tint', over: 'surface' }, TEXT],
  ['accent-text on accent-tint over surface (step eyebrow chip, active badge, changed memory cell)', 'accent-text', { tint: 'accent-tint', over: 'surface' }, TEXT],
  ['ink on ok-tint over surface (completed button, good option)', 'ink', { tint: 'ok-tint', over: 'surface' }, TEXT],
  ['ok-ink on ok-tint over surface (best pick verdict, done pill number)', 'ok-ink', { tint: 'ok-tint', over: 'surface' }, TEXT],
  ['ink on warn-tint over surface (acceptable option, warning card)', 'ink', { tint: 'warn-tint', over: 'surface' }, TEXT],
  ['warn-ink on warn-tint over surface (acceptable verdict, human-scale chip)', 'warn-ink', { tint: 'warn-tint', over: 'surface' }, TEXT],
  ['ink on bad-tint over surface (weak option, error box)', 'ink', { tint: 'bad-tint', over: 'surface' }, TEXT],
  ['bad-ink on bad-tint over surface (weak verdict, error title, removed tree row)', 'bad-ink', { tint: 'bad-tint', over: 'surface' }, TEXT],

  // diagram-specific composites (tints inside the framed view)
  ['accent-text on accent-tint over view bg (on bits, active cells, flow now, ladder highlight, CPU boxes)', 'accent-text', { tint: 'accent-tint', over: 'view-bg' }, TEXT],
  ['ink on accent-tint over view bg (flow step, tree row state-on)', 'ink', { tint: 'accent-tint', over: 'view-bg' }, TEXT],
  ['ink-2 on accent-tint over view bg (dimmed labels on highlighted rows)', 'ink-2', { tint: 'accent-tint', over: 'view-bg' }, TEXT],
  ['warn-ink on warn-tint over view bg (stale NAND pages, timeline tone-c bars, warned cells)', 'warn-ink', { tint: 'warn-tint', over: 'view-bg' }, TEXT],
  ['ink on warn-tint over view bg (stale NAND page text, warned cell values)', 'ink', { tint: 'warn-tint', over: 'view-bg' }, TEXT],
  ['ok-ink on ok-tint over view bg (valid NAND pages, timeline tone-b bars, done flow numbers)', 'ok-ink', { tint: 'ok-tint', over: 'view-bg' }, TEXT],
  ['ink on ok-tint over view bg (valid NAND page text)', 'ink', { tint: 'ok-tint', over: 'view-bg' }, TEXT],
  ['bad-ink on bad-tint over view bg (removed tree rows, bad NAND pages)', 'bad-ink', { tint: 'bad-tint', over: 'view-bg' }, TEXT],
  ['accent-ink on accent over view bg (flow current number, timeline write/active bar, writing NAND page)', 'accent-ink', 'accent', TEXT],
  ['ink-2 on surface over view bg (timeline tone-d bars)', 'ink-2', 'surface', TEXT],

  // page-bg composites (level chips, playground message tones)
  ['ink on accent-tint over page bg', 'ink', { tint: 'accent-tint', over: 'bg' }, TEXT],
  ['accent-text on accent-tint over page bg (Core level chip, current preset)', 'accent-text', { tint: 'accent-tint', over: 'bg' }, TEXT],
  ['warn-ink on warn-tint over page bg (Working knowledge level chip)', 'warn-ink', { tint: 'warn-tint', over: 'bg' }, TEXT],

  // focus indicators (non-text, 3:1)
  ['focus ring on surface', 'focus', 'surface', UI],
  ['focus ring on page bg', 'focus', 'bg', UI],
  ['focus ring on surface-2 (controls inside tinted panels)', 'focus', 'surface-2', UI],
  ['focus ring on stage bg (controls inside the player)', 'focus', 'stage-bg', UI],

  // decorative only — ink-3 never carries readable information
  ['DECORATIVE ink-3 glyphs / dots on surface (exempt: decorative only)', 'ink-3', 'surface', 0],
  ['DECORATIVE ink-3 glyphs / dots on page bg (exempt: decorative only)', 'ink-3', 'bg', 0],
];

// token parity: both themes must define the same colour tokens. Typography and
// layout tokens (fonts, --top-h) are inherited from :root and intentionally shared.
const INHERITED = new Set(['font-mono', 'font-sans', 'top-h']);
const lightKeys = Object.keys(themes.light).filter((k) => !INHERITED.has(k)).sort();
const darkKeys = Object.keys(themes.dark).filter((k) => !INHERITED.has(k)).sort();
const problems = [];
const missingInDark = lightKeys.filter((k) => !darkKeys.includes(k));
const missingInLight = darkKeys.filter((k) => !lightKeys.includes(k));
if (missingInDark.length) problems.push(`dark theme is missing tokens: ${missingInDark.join(', ')}`);
if (missingInLight.length) problems.push(`light theme is missing tokens: ${missingInLight.join(', ')}`);
console.log(`colour tokens: ${lightKeys.length} light · ${darkKeys.length} dark (+${INHERITED.size} shared typography/layout) · parity ${missingInDark.length + missingInLight.length === 0 ? 'OK' : 'BROKEN'}`);

// sweep
const rows = [];
for (const theme of ['light', 'dark']) {
  console.log(`\n== ${theme} theme ==`);
  for (const [label, fgName, bgSpec, min] of PAIRS) {
    const fg = token(theme, fgName);
    const bg = resolveBg(theme, bgSpec);
    const ratio = contrast(over(fg, bg), bg);
    const pass = min === 0 ? true : ratio >= min - 0.005;
    rows.push({ theme, label, fgName, ratio, min, pass });
    if (min === 0) {
      console.log(`INFO  [${theme}] ${ratio.toFixed(2)}:1 · ${label}`);
    } else if (!pass || verbose) {
      console.log(`${pass ? 'PASS' : 'FAIL'}  [${theme}] ${ratio.toFixed(2)}:1 (needs ≥ ${min.toFixed(1)}) · ${label}`);
    }
  }
}

const required = rows.filter((r) => r.min > 0);
const failed = required.filter((r) => !r.pass);
const tightest = [...required].sort((a, b) => a.ratio - b.ratio).slice(0, 8);

console.log('\n== Summary ==');
console.log(`pairs checked: ${rows.length} (${required.length} required, ${rows.length - required.length} decorative)`);
console.log(`tokens: ${lightKeys.length} light · ${darkKeys.length} dark`);
console.log('tightest required pairs:');
for (const r of tightest) console.log(`  ${r.ratio.toFixed(2)}:1  [${r.theme}] ${r.label} (needs ≥ ${r.min.toFixed(1)})`);
if (failed.length) {
  console.log(`\nFAILURES (${failed.length}):`);
  for (const r of failed) console.log(`  [${r.theme}] ${r.ratio.toFixed(2)}:1 < ${r.min.toFixed(1)} · ${r.label}`);
}
for (const p of problems) console.log('PROBLEM: ' + p);
const ok = failed.length === 0 && problems.length === 0;
console.log('\nRESULT: ' + (ok ? 'PASS' : 'FAIL'));
process.exit(ok ? 0 : 1);
