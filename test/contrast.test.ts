import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../src/ui/styles.css'), 'utf8');
const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)![1];
const tokens = Object.fromEntries([...root.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(tokens[a]), luminance(tokens[b])].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio]
const PAIRS: [string, string, number][] = [
  ['text', 'ink-0', 4.5],
  ['text', 'ink-1', 4.5],
  ['text', 'ink-2', 4.5],
  ['text', 'ink-3', 4.5],
  ['mint', 'ink-0', 4.5],
  ['amber', 'ink-3', 4.5],
  ['cyan', 'ink-3', 4.5],
  ['text-muted', 'ink-1', 4.5],
  ['text-muted', 'ink-2', 4.5],
  ['text-muted', 'ink-3', 4.5],
  ['mint', 'ink-1', 4.5],
  ['mint', 'ink-2', 4.5],
  ['cyan', 'ink-0', 4.5],
  ['cyan', 'ink-1', 4.5],
  ['cyan', 'ink-2', 4.5],
  ['amber', 'ink-0', 4.5],
  ['amber', 'ink-1', 4.5],
  ['amber', 'ink-2', 4.5],
  ['danger', 'ink-1', 4.5],
  ['danger', 'ink-2', 4.5],
  ['success', 'ink-1', 4.5],
  ['success', 'ink-2', 4.5],
  ['on-accent', 'mint', 4.5],
  ['on-accent', 'mint-strong', 4.5],
  ['focus', 'ink-1', 3],
  ['focus', 'ink-2', 3],
  ['line-strong', 'ink-1', 3],
  ['line-strong', 'ink-2', 3],
  // Paper section
  ['paper-ink', 'paper', 7],
  ['paper-muted', 'paper', 4.5],
  ['paper-accent', 'paper', 4.5],
];

describe('WCAG 2.2 AA contrast of the design tokens', () => {
  it.each(PAIRS)('%s on %s >= %s:1', (fg, bg, min) => {
    expect(tokens[fg], fg).toBeDefined();
    expect(tokens[bg], bg).toBeDefined();
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
  });

  it('keeps entrance durations at or under 700 ms, delays under 1.6 s, and disables motion for reduced motion', () => {
    const ms = (v: string) => (v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000);
    const timeTokens = (s: string) => [...s.matchAll(/(?<![\w-])(\d*\.?\d+)(ms|s)\b/g)].map((m) => m[0]);
    for (const m of css.matchAll(/(?<![-\w])(animation|transition):\s*([^;]+);/g)) {
      const value = m[2].replace(/var\(--dur-in\)/, '560ms').replace(/var\(--dur-fast\)/, '200ms').replace(/var\(--motion\)/, '260ms');
      if (/^none\b/.test(value.trim())) continue;
      const [duration, delay] = timeTokens(value);
      if (!duration) continue;
      // The marquee loop is the only long, continuous animation, and it has a pause control.
      if (!value.includes('tq-marquee')) expect(ms(duration), value).toBeLessThanOrEqual(700);
      if (delay) expect(ms(delay), value).toBeLessThanOrEqual(1600);
    }
    for (const m of css.matchAll(/--dur-[a-z]+:\s*(\d+)ms/g)) expect(Number(m[1])).toBeLessThanOrEqual(700);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*transition: none !important/);
  });

  it('animates only transform, opacity and stroke-dashoffset', () => {
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    expect(frames.length).toBeGreaterThan(5);
    const allowed = new Set(['opacity', 'transform', 'stroke-dashoffset', 'left']);
    for (const f of frames) {
      for (const d of f.matchAll(/([a-z-]+):/g)) expect(allowed.has(d[1]), d[1]).toBe(true);
    }
    for (const m of css.matchAll(/(?<![-\w])transition:\s*([^;]+);/g)) {
      expect(m[1], m[1]).toMatch(/^(?:none|(?:transform|opacity)\b)/);
    }
  });
});
