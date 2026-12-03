import type { LocalTimeType, ZoneData } from './types';

/**
 * Parse a TZif (RFC 9636) v2+ binary and return the 64-bit data block
 * plus the POSIX TZ footer. Used at build time only.
 */
export function parseTzif(buf: Uint8Array): ZoneData {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const magic = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
  if (magic !== 'TZif') throw new Error('Not a TZif file');
  const version = buf[4];
  if (version < 0x32) throw new Error('TZif v1 files are not supported');

  const header = (off: number) => ({
    isutcnt: view.getUint32(off + 20),
    isstdcnt: view.getUint32(off + 24),
    leapcnt: view.getUint32(off + 28),
    timecnt: view.getUint32(off + 32),
    typecnt: view.getUint32(off + 36),
    charcnt: view.getUint32(off + 40),
  });

  // Skip the v1 (32-bit) block.
  const h1 = header(0);
  let off =
    44 +
    h1.timecnt * 5 +
    h1.typecnt * 6 +
    h1.charcnt +
    h1.leapcnt * 8 +
    h1.isstdcnt +
    h1.isutcnt;

  const h = header(off);
  off += 44;
  const at: number[] = [];
  for (let i = 0; i < h.timecnt; i++) {
    at.push(Number(view.getBigInt64(off + i * 8)));
  }
  off += h.timecnt * 8;
  const idx: number[] = [];
  for (let i = 0; i < h.timecnt; i++) idx.push(buf[off + i]);
  off += h.timecnt;
  const rawTypes: { ut: number; dst: 0 | 1; ai: number }[] = [];
  for (let i = 0; i < h.typecnt; i++) {
    const p = off + i * 6;
    rawTypes.push({ ut: view.getInt32(p), dst: buf[p + 4] ? 1 : 0, ai: buf[p + 5] });
  }
  off += h.typecnt * 6;
  const chars = buf.subarray(off, off + h.charcnt);
  off += h.charcnt + h.leapcnt * 12 + h.isstdcnt + h.isutcnt;

  const abbrAt = (i: number) => {
    let end = i;
    while (end < chars.length && chars[end] !== 0) end++;
    return String.fromCharCode(...chars.subarray(i, end));
  };
  const types: LocalTimeType[] = rawTypes.map((t) => [t.ut, t.dst, abbrAt(t.ai)]);

  // Footer: "\n<POSIX TZ>\n"
  let footer = '';
  if (buf[off] === 0x0a) {
    let end = off + 1;
    while (end < buf.length && buf[end] !== 0x0a) end++;
    footer = String.fromCharCode(...buf.subarray(off + 1, end));
  }

  // RFC 9636: type 0 applies before the first transition.
  return { types, at, idx, initial: 0, footer };
}
