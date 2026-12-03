// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { mount } from './helpers/mount';
import { horizonWords, WHY_HORIZON_DAYS } from '../src/core/explain';

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

describe('the look-ahead wording comes from the horizon constant', () => {
  it('has no literal span in any source copy (comments aside)', () => {
    for (const f of walk(resolve(__dirname, '../src')).filter((p) => /\.ts$/.test(p))) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, f).not.toMatch(/\b(2|two) years\b/i);
    }
  });

  it('shows the wording the constant produces in the explanation panel', () => {
    const m = mount();
    const rows = m.$$<HTMLButtonElement>('.appt__select[data-id]');
    const texts: string[] = [];
    for (const r of rows) {
      r.click();
      texts.push(m.$('#details').textContent!);
    }
    const phrase = `no offset change in the next ${horizonWords(WHY_HORIZON_DAYS)}`;
    expect(texts.some((t) => t.includes(phrase))).toBe(true);
    for (const t of texts) expect(t).not.toMatch(/next \d+ days|next two/);
  });
});
