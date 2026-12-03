import type { Comparison, ComparisonEntry, Provenance } from './types';
import { toCsvText } from './csv';
import { formatLocal, formatOffset, formatShift, formatUtc } from './format';
import { elsewhereSentence, summarySentence, whyText, type Analysis, type EntryAnalysis } from './analysis';
import { diffSentence, type ReleaseDiff } from './diff';

export type ReportFormat = 'json' | 'markdown' | 'csv';

export interface ReportFile {
  filename: string;
  mime: string;
  body: string;
}

export interface ReportProvenance {
  a: Provenance;
  b: Provenance;
}

const REPORT_KIND = 'timequake-report';

function stamp(generatedAt: string): string {
  return generatedAt.replace(/[:.]/g, '-');
}

function utcOrBlank(v: number | null): string {
  return v === null ? '' : formatUtc(v);
}

function offsetOrBlank(v: number | null): string {
  return v === null ? '' : formatOffset(v, true);
}

function mdCell(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n|\r/g, ' ');
}

function provenanceLines(label: string, p: Provenance): string[] {
  return [
    `- **${label}: tz ${p.release}**`,
    `  - Package: ${p.sourcePackage} ${p.sourceVersion}`,
    `  - Source: ${p.sourceUrl}`,
    `  - SHA-256: \`${p.sha256}\``,
    `  - tzdata.zi header: \`${p.ziHeader}\``,
  ];
}

export function toReport(
  comparison: Comparison,
  provenance: ReportProvenance,
  generatedAt: string,
  format: ReportFormat,
  analysis: Analysis,
  diff?: ReleaseDiff,
): ReportFile {
  const base = `timequake-report-${provenance.a.release}-vs-${provenance.b.release}-${stamp(generatedAt)}`;
  const iso = (u: number | null) => (u === null ? null : formatUtc(u));
  const diffLines = (d: ReleaseDiff): string[] => [
    `${diffSentence(d)}. Compared over ${d.window.fromYear} to ${d.window.toYear} (UTC).`,
    '',
    ...d.differing.flatMap((z) => [
      `- **${z.zoneId}**${z.aliases.length ? ` (also: ${z.aliases.join(', ')})` : ''}: first difference ${formatUtc(z.first).slice(0, 10)} (UTC). ${mdCell(z.description)}`,
    ]),
    ...(d.added.length ? ['', `Names only in tz ${d.releaseB}: ${d.added.join(', ')}`] : []),
    ...(d.removed.length ? ['', `Names only in tz ${d.releaseA}: ${d.removed.join(', ')}`] : []),
    '',
  ];
  if (format === 'json') {
    const body = {
      kind: REPORT_KIND,
      version: 1,
      generatedAt,
      provenance,
      summary: {
        releaseA: comparison.releaseA,
        releaseB: comparison.releaseB,
        shiftedCount: comparison.shiftedCount,
        totalCount: comparison.totalCount,
        affectedCount: analysis.affected,
        elsewhereCount: analysis.elsewhere,
        outcomes: analysis.counts,
        outcomeSummary: summarySentence(analysis.counts, analysis.total),
        elsewhereSummary: elsewhereSentence(analysis),
      },
      entries: comparison.entries,
      analysis: analysis.entries.map((a) => ({
        appointmentId: a.appointmentId,
        outcome: a.kind,
        outcomeLabel: a.label,
        headline: a.headline,
        consequence: a.consequence,
        why: whyText(a),
        otherZonesThatShift: a.elsewhere,
      })),
      ...(diff
        ? {
            releaseDiff: {
              sentence: diffSentence(diff),
              window: { fromYear: diff.window.fromYear, toYear: diff.window.toYear },
              zonesCompared: diff.compared,
              namesCompared: diff.namesCompared,
              differing: diff.differing.map((z) => ({
                zoneId: z.zoneId,
                aliases: z.aliases,
                firstDifference: iso(z.first),
                until: iso(z.until),
                description: z.description,
              })),
              added: diff.added,
              removed: diff.removed,
            },
          }
        : {}),
    };
    return { filename: `${base}.json`, mime: 'application/json', body: JSON.stringify(body, null, 2) + '\n' };
  }

  if (format === 'csv') {
    const rows: string[][] = [
      ['# TimeQuake report', `generated ${generatedAt}`],
      ['# summary', summarySentence(analysis.counts, analysis.total), elsewhereSentence(analysis) ?? ''],
      ['# dataset A', provenance.a.release, `${provenance.a.sourcePackage} ${provenance.a.sourceVersion}`, provenance.a.sourceUrl, provenance.a.sha256],
      ['# dataset B', provenance.b.release, `${provenance.b.sourcePackage} ${provenance.b.sourceVersion}`, provenance.b.sourceUrl, provenance.b.sha256],
      ...(diff
        ? [
            ['# zones compared', String(diff.compared), 'differ', String(diff.differing.length), 'window', `${diff.window.fromYear}-${diff.window.toYear}`],
            ...diff.differing.map((z) => ['# zone differs', z.zoneId, z.aliases.join(' '), iso(z.first) ?? '', iso(z.until) ?? '', z.description]),
          ]
        : []),
      [
        'id', 'title', 'local', 'zone',
        'utc_a', 'offset_a', 'abbr_a', 'status_a',
        'utc_b', 'offset_b', 'abbr_b', 'status_b',
        'shift_minutes', 'shifted',
        'outcome', 'headline', 'why',
      ],
      ...comparison.entries.map((e, i) => [
        e.appointmentId, e.title, formatLocal(e.local), e.zoneId,
        utcOrBlank(e.a.utcSeconds), offsetOrBlank(e.a.offsetSeconds), e.a.abbr ?? '', e.a.status,
        utcOrBlank(e.b.utcSeconds), offsetOrBlank(e.b.offsetSeconds), e.b.abbr ?? '', e.b.status,
        e.shiftMinutes === null ? '' : String(e.shiftMinutes), e.shifted ? 'yes' : 'no',
        analysis.entries[i].label, analysis.entries[i].headline, whyText(analysis.entries[i]) ?? '',
      ]),
    ];
    return { filename: `${base}.csv`, mime: 'text/csv', body: toCsvText(rows) };
  }

  const row = (e: ComparisonEntry, i: number) =>
    `| ${[
      analysis.entries[i].kind === 'same' ? analysis.entries[i].label : `**${analysis.entries[i].label}**`,
      mdCell(e.title),
      `${formatLocal(e.local)} ${e.zoneId}`,
      e.a.utcSeconds === null ? 'absent' : `${formatUtc(e.a.utcSeconds)} (${e.a.status})`,
      e.b.utcSeconds === null ? 'absent' : `${formatUtc(e.b.utcSeconds)} (${e.b.status})`,
      formatShift(e.shiftMinutes, true),
    ].join(' | ')} |`;
  const sectionFor = (pick: (a: EntryAnalysis) => boolean) =>
    analysis.entries.flatMap((a, i) => {
      if (!pick(a)) return [];
      const e = comparison.entries[i];
      const why = whyText(a);
      return [
        `### ${mdCell(e.title)}`,
        '',
        `- Outcome: ${a.label}`,
        `- ${mdCell(a.headline)}`,
        `- ${mdCell(a.consequence)}`,
        ...(why ? [`- Why: ${mdCell(why)}`] : []),
        '',
      ];
    });
  const affectedSections = sectionFor((a) => a.kind === 'moves' || a.kind === 'recheck');
  const elsewhereSections = sectionFor((a) => a.kind === 'elsewhere');
  const second = elsewhereSentence(analysis);
  const lines = [
    `# TimeQuake report: tz ${provenance.a.release} vs ${provenance.b.release}`,
    '',
    `Generated: ${generatedAt}`,
    '',
    `**${summarySentence(analysis.counts, analysis.total)}**`,
    ...(second ? ['', second] : []),
    '',
    '## Datasets',
    '',
    ...provenanceLines('A', provenance.a),
    ...provenanceLines('B', provenance.b),
    '',
    '## Appointments',
    '',
    `| Result | Title | Local time | UTC (${provenance.a.release}) | UTC (${provenance.b.release}) | Shift |`,
    '| --- | --- | --- | --- | --- | --- |',
    ...comparison.entries.map(row),
    '',
    ...(affectedSections.length ? ['## Affected appointments', '', ...affectedSections] : []),
    ...(elsewhereSections.length ? ['## Shifts elsewhere', '', 'These keep their moment, but a clock in another zone of the schedule reads differently. They count as affected only if someone in that zone attends.', '', ...elsewhereSections] : []),
    ...(diff ? ['## Zones that differ between the releases', '', ...diffLines(diff)] : []),
  ];
  return { filename: `${base}.md`, mime: 'text/markdown', body: lines.join('\n') };
}

/** Parse a JSON report back into a Comparison. */
export function parseJsonReport(text: string): Comparison {
  const data = JSON.parse(text) as {
    kind?: string;
    summary?: Comparison & Record<string, unknown>;
    entries?: ComparisonEntry[];
  };
  if (data.kind !== REPORT_KIND || !data.summary || !Array.isArray(data.entries)) {
    throw new Error('Not a TimeQuake JSON report.');
  }
  return {
    releaseA: data.summary.releaseA,
    releaseB: data.summary.releaseB,
    entries: data.entries,
    shiftedCount: data.summary.shiftedCount,
    totalCount: data.summary.totalCount,
  };
}
