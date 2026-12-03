import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../src/ui/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declaration blocks whose selector list includes `selector`. */
function blocks(selector: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const list = m[1].split(',').map((s) => s.trim());
    if (list.includes(selector)) out.push(m[2]);
  }
  return out;
}

describe('stylesheet', () => {
  it('does not give the consequence sentence the box styling of the zone filter bar', () => {
    const rules = blocks('.explain__consequence');
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) expect(r).not.toMatch(/border|background|padding/);
    expect(blocks('.zonefilter').join('')).toMatch(/border/);
  });

  it('keeps a before and after time on one line', () => {
    expect(blocks('.tl-time').join('')).toMatch(/white-space:\s*nowrap/);
  });
});
