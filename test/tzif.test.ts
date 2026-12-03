import { describe, expect, it } from 'vitest';
import { parseTzif } from '../src/core/tzif';
import { evalPosix, parsePosixTz, ruleLocalSeconds, daysFromCivil } from '../src/core/posix';

/** Build a minimal TZif v2 file: empty v1 block, then a v2 block. */
function tzifFixture(opts: { at: number[]; idx: number[]; types: [number, 0 | 1, number][]; chars: string; footer: string }): Uint8Array {
  const header = (timecnt: number, typecnt: number, charcnt: number) => {
    const b = new Uint8Array(44);
    b.set([0x54, 0x5a, 0x69, 0x66, 0x32]); // "TZif2"
    const v = new DataView(b.buffer);
    v.setUint32(32, timecnt);
    v.setUint32(36, typecnt);
    v.setUint32(40, charcnt);
    return b;
  };
  const parts: Uint8Array[] = [header(0, 1, 1), new Uint8Array(6 + 1)];
  parts.push(header(opts.at.length, opts.types.length, opts.chars.length));
  const times = new Uint8Array(opts.at.length * 8);
  opts.at.forEach((t, i) => new DataView(times.buffer).setBigInt64(i * 8, BigInt(t)));
  parts.push(times, Uint8Array.from(opts.idx));
  const types = new Uint8Array(opts.types.length * 6);
  opts.types.forEach(([ut, dst, ai], i) => {
    const v = new DataView(types.buffer);
    v.setInt32(i * 6, ut);
    types[i * 6 + 4] = dst;
    types[i * 6 + 5] = ai;
  });
  parts.push(types, new TextEncoder().encode(opts.chars), new TextEncoder().encode(`\n${opts.footer}\n`));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

describe('TZif parser', () => {
  it('reads the 64-bit block, abbreviations, and the POSIX footer', () => {
    const z = parseTzif(
      tzifFixture({
        at: [-2_000_000_000, 1_000_000_000],
        idx: [1, 2],
        types: [[-29548, 0, 0], [-28800, 0, 4], [-25200, 1, 8]],
        chars: 'LMT\0PST\0PDT\0',
        footer: 'PST8PDT,M3.2.0,M11.1.0',
      }),
    );
    expect(z.at).toEqual([-2_000_000_000, 1_000_000_000]);
    expect(z.idx).toEqual([1, 2]);
    expect(z.types).toEqual([[-29548, 0, 'LMT'], [-28800, 0, 'PST'], [-25200, 1, 'PDT']]);
    expect(z.initial).toBe(0);
    expect(z.footer).toBe('PST8PDT,M3.2.0,M11.1.0');
  });

  it('rejects non-TZif input and v1-only files', () => {
    expect(() => parseTzif(new Uint8Array(60))).toThrow('Not a TZif file');
    const v1 = tzifFixture({ at: [], idx: [], types: [[0, 0, 0]], chars: 'UTC\0', footer: 'UTC0' });
    v1[4] = 0;
    expect(() => parseTzif(v1)).toThrow('v1');
  });
});

describe('POSIX TZ footer', () => {
  it('parses US rules', () => {
    expect(parsePosixTz('PST8PDT,M3.2.0,M11.1.0')).toEqual({
      stdAbbr: 'PST',
      stdOffset: -28800,
      dst: {
        abbr: 'PDT',
        offset: -25200,
        start: { kind: 'M', month: 3, week: 2, weekday: 0, time: 7200 },
        end: { kind: 'M', month: 11, week: 1, weekday: 0, time: 7200 },
      },
    });
  });

  it('parses fixed offsets, quoted names, J/n rules, and extended times', () => {
    expect(parsePosixTz('MST7')).toEqual({ stdAbbr: 'MST', stdOffset: -25200 });
    expect(parsePosixTz('<+0545>-5:45')).toEqual({ stdAbbr: '+0545', stdOffset: 20700 });
    const lh = parsePosixTz('<+1030>-10:30<+11>-11,M10.1.0,M4.1.0');
    expect(lh.dst?.offset).toBe(39600);
    const j = parsePosixTz('EST5EDT,J60/-1,59/167');
    expect(j.dst?.start).toEqual({ kind: 'J', day: 60, time: -3600 });
    expect(j.dst?.end).toEqual({ kind: 'n', day: 59, time: 167 * 3600 });
    expect(() => parsePosixTz('X1')).toThrow('Invalid POSIX TZ');
  });

  it('computes rule dates, including "last Sunday" and Julian day 60', () => {
    const lastSunOct = ruleLocalSeconds({ kind: 'M', month: 10, week: 5, weekday: 0, time: 3600 }, 2026);
    expect(lastSunOct).toBe(daysFromCivil(2026, 10, 25) * 86400 + 3600);
    // J60 is always March 1 because Feb 29 is never counted.
    expect(ruleLocalSeconds({ kind: 'J', day: 60, time: 0 }, 2028)).toBe(daysFromCivil(2028, 3, 1) * 86400);
    expect(ruleLocalSeconds({ kind: 'n', day: 59, time: 0 }, 2028)).toBe(daysFromCivil(2028, 2, 29) * 86400);
  });

  it('evaluates DST at both edges of the US 2026 transitions', () => {
    const tz = parsePosixTz('PST8PDT,M3.2.0,M11.1.0');
    const start = Date.UTC(2026, 2, 8, 10) / 1000;
    const end = Date.UTC(2026, 10, 1, 9) / 1000;
    expect(evalPosix(tz, start - 1).abbr).toBe('PST');
    expect(evalPosix(tz, start).abbr).toBe('PDT');
    expect(evalPosix(tz, end - 1).abbr).toBe('PDT');
    expect(evalPosix(tz, end).abbr).toBe('PST');
  });

  it('matches days_from_civil against Date.UTC', () => {
    for (const [y, m, d] of [[1970, 1, 1], [2000, 2, 29], [2026, 12, 4], [1900, 3, 1], [2199, 12, 31]]) {
      expect(daysFromCivil(y, m, d)).toBe(Date.UTC(y, m - 1, d) / 86400000);
    }
  });
});
