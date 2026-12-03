/**
 * POSIX TZ string parsing and evaluation (the TZif footer, RFC 9636 §3.3).
 * Pure UTC arithmetic only: no host time zone data is consulted.
 */

export type PosixRule =
  | { kind: 'J'; day: number; time: number } // Jn: 1..365, Feb 29 never counted
  | { kind: 'n'; day: number; time: number } // n: 0..365, Feb 29 counted
  | { kind: 'M'; month: number; week: number; weekday: number; time: number };

export interface PosixTz {
  stdAbbr: string;
  /** UT offset in seconds, east positive (the inverse of the POSIX sign). */
  stdOffset: number;
  dst?: { abbr: string; offset: number; start: PosixRule; end: PosixRule };
}

class Cursor {
  i = 0;
  constructor(readonly s: string) {}
  peek(): string {
    return this.s[this.i] ?? '';
  }
  done(): boolean {
    return this.i >= this.s.length;
  }
  fail(msg: string): never {
    throw new Error(`Invalid POSIX TZ "${this.s}" at ${this.i}: ${msg}`);
  }
}

function readName(c: Cursor): string {
  if (c.peek() === '<') {
    const end = c.s.indexOf('>', c.i);
    if (end < 0) c.fail('unterminated quoted name');
    const name = c.s.slice(c.i + 1, end);
    c.i = end + 1;
    return name;
  }
  const start = c.i;
  while (/[A-Za-z]/.test(c.peek())) c.i++;
  if (c.i - start < 3) c.fail('name must have at least 3 letters');
  return c.s.slice(start, c.i);
}

/** Reads [+-]hh[:mm[:ss]] and returns signed seconds. */
function readHms(c: Cursor): number {
  let sign = 1;
  if (c.peek() === '+' || c.peek() === '-') {
    if (c.peek() === '-') sign = -1;
    c.i++;
  }
  const parts: number[] = [];
  for (let p = 0; p < 3; p++) {
    const start = c.i;
    while (/[0-9]/.test(c.peek())) c.i++;
    if (start === c.i) c.fail('expected digits');
    parts.push(Number(c.s.slice(start, c.i)));
    if (c.peek() !== ':' || p === 2) break;
    c.i++;
  }
  const [h, m = 0, s = 0] = parts;
  return sign * (h * 3600 + m * 60 + s);
}

function readNumber(c: Cursor): number {
  const start = c.i;
  while (/[0-9]/.test(c.peek())) c.i++;
  if (start === c.i) c.fail('expected number');
  return Number(c.s.slice(start, c.i));
}

function readRule(c: Cursor): PosixRule {
  let rule: PosixRule;
  if (c.peek() === 'J') {
    c.i++;
    rule = { kind: 'J', day: readNumber(c), time: 7200 };
  } else if (c.peek() === 'M') {
    c.i++;
    const month = readNumber(c);
    if (c.peek() !== '.') c.fail('expected "."');
    c.i++;
    const week = readNumber(c);
    if (c.peek() !== '.') c.fail('expected "."');
    c.i++;
    const weekday = readNumber(c);
    rule = { kind: 'M', month, week, weekday, time: 7200 };
  } else {
    rule = { kind: 'n', day: readNumber(c), time: 7200 };
  }
  if (c.peek() === '/') {
    c.i++;
    rule.time = readHms(c);
  }
  return rule;
}

export function parsePosixTz(s: string): PosixTz {
  const c = new Cursor(s);
  const stdAbbr = readName(c);
  const stdOffset = 0 - readHms(c) || 0; // avoid -0 for GMT0
  if (c.done()) return { stdAbbr, stdOffset };
  const dstAbbr = readName(c);
  let dstOffset = stdOffset + 3600;
  if (!c.done() && c.peek() !== ',') dstOffset = 0 - readHms(c) || 0;
  let start: PosixRule;
  let end: PosixRule;
  if (c.done()) {
    // POSIX leaves the default implementation-defined; tzcode uses US rules.
    start = { kind: 'M', month: 3, week: 2, weekday: 0, time: 7200 };
    end = { kind: 'M', month: 11, week: 1, weekday: 0, time: 7200 };
  } else {
    if (c.peek() !== ',') c.fail('expected ","');
    c.i++;
    start = readRule(c);
    if (c.peek() !== ',') c.fail('expected ","');
    c.i++;
    end = readRule(c);
  }
  if (!c.done()) c.fail('trailing characters');
  return { stdAbbr, stdOffset, dst: { abbr: dstAbbr, offset: dstOffset, start, end } };
}

const DAY = 86400;

/** Days since 1970-01-01 for a proleptic Gregorian date. */
export function daysFromCivil(year: number, month: number, day: number): number {
  // Howard Hinnant's days_from_civil; avoids Date.UTC's two-digit-year quirk.
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Local (wall-clock) seconds at which `rule` fires in `year`. */
export function ruleLocalSeconds(rule: PosixRule, year: number): number {
  const jan1 = daysFromCivil(year, 1, 1);
  let days: number;
  if (rule.kind === 'J') {
    days = jan1 + rule.day - 1 + (isLeap(year) && rule.day >= 60 ? 1 : 0);
  } else if (rule.kind === 'n') {
    days = jan1 + rule.day;
  } else {
    const first = daysFromCivil(year, rule.month, 1);
    const firstWeekday = (((first + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
    let d = first + ((rule.weekday - firstWeekday + 7) % 7) + (rule.week - 1) * 7;
    const nextMonth = rule.month === 12 ? daysFromCivil(year + 1, 1, 1) : daysFromCivil(year, rule.month + 1, 1);
    while (d >= nextMonth) d -= 7;
    days = d;
  }
  return days * DAY + rule.time;
}

export interface PosixEvent {
  at: number;
  offset: number;
  isDst: 0 | 1;
  abbr: string;
}

/** UTC instants of the DST start and end for one year. */
export function posixEventsForYear(tz: PosixTz, year: number): PosixEvent[] {
  if (!tz.dst) return [];
  const { dst } = tz;
  return [
    { at: ruleLocalSeconds(dst.start, year) - tz.stdOffset, offset: dst.offset, isDst: 1, abbr: dst.abbr },
    { at: ruleLocalSeconds(dst.end, year) - dst.offset, offset: tz.stdOffset, isDst: 0, abbr: tz.stdAbbr },
  ];
}

export function utcYear(utcSeconds: number): number {
  return new Date(utcSeconds * 1000).getUTCFullYear();
}

/** Offset, DST flag, and abbreviation the rule gives at a UTC instant. */
export function evalPosix(tz: PosixTz, utcSeconds: number): Omit<PosixEvent, 'at'> {
  const std = { offset: tz.stdOffset, isDst: 0 as const, abbr: tz.stdAbbr };
  if (!tz.dst) return std;
  const y = utcYear(utcSeconds + tz.stdOffset);
  const events = [y - 1, y, y + 1]
    .flatMap((yr) => posixEventsForYear(tz, yr))
    // On a tie (year-round DST), let the DST start win over the previous end.
    .sort((p, q) => p.at - q.at || p.isDst - q.isDst);
  let current: Omit<PosixEvent, 'at'> = std;
  for (const e of events) {
    if (e.at > utcSeconds) break;
    current = { offset: e.offset, isDst: e.isDst, abbr: e.abbr };
  }
  return current;
}
