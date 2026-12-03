import type { Provenance, Schedule } from '../core/types';
import { diffSentence, type ReleaseDiff } from '../core/diff';
import type { Store } from './store';
import { importAuto, MAX_APPOINTMENTS, MAX_IMPORT_BYTES } from '../core/importer';
import { csvTemplate, toCsv, toJson } from '../core/serializer';
import { toReport, type ReportFile, type ReportFormat } from '../core/report';
import { append, clear, h } from './dom';

export type Download = (file: ReportFile) => void;

/** Trigger a browser download of a generated text file. */
export function browserDownload(file: ReportFile): void {
  const url = URL.createObjectURL(new Blob([file.body], { type: `${file.mime};charset=utf-8` }));
  const a = h('a', { href: url, download: file.filename, hidden: true });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function mountProvenance(root: HTMLElement, a: Provenance, b: Provenance, diff: ReleaseDiff): void {
  const col = (label: string, p: Provenance) =>
    h('section', { class: 'prov-col' },
      h('h3', { class: 'prov-col__title' }, `${label}: tz ${p.release}`),
      h('dl', { class: 'kv' },
        h('dt', {}, 'Package'), h('dd', {}, `${p.sourcePackage} ${p.sourceVersion} (Python wheel)`),
        h('dt', {}, 'Source'), h('dd', {}, h('a', { href: p.sourceUrl, rel: 'noreferrer' }, p.sourceUrl)),
        h('dt', {}, 'SHA-256'), h('dd', { class: 'hash' }, p.sha256),
        h('dt', {}, 'tzdata.zi'), h('dd', { class: 'num' }, p.ziHeader),
      ),
    );
  root.append(
    h('p', { class: 'prov-note' },
      'This comparison uses two pinned tzdata packages bundled with the page. The browser\u2019s own time zone data is never used.'),
    h('details', { class: 'how' },
      h('summary', {}, 'How this was computed'),
      h('p', { class: 'muted small how__text' },
        'Both datasets were compiled at build time from the pinned packages after their SHA-256 hashes and release labels were verified.'),
      h('p', { class: 'muted small how__text', id: 'how-compared' },
        `Every zone in both packages was compared: ${diff.compared} zones (${diff.namesCompared} names, counting aliases), over ${diff.window.fromYear} to ${diff.window.toYear} (UTC). ${diffSentence(diff)}.`),
      h('div', { class: 'prov-grid' }, col('Before', a), col('After', b)),
    ),
  );
}

export interface ImportPanel {
  /** Disclosure button for the schedule toolbar. */
  toggle: HTMLButtonElement;
  /** Inline region the toggle opens. */
  panel: HTMLElement;
}

export interface ImportOptions {
  /** Called after the user confirmed an import and the schedule was replaced. */
  onReplaced?: () => void;
}

/** How many skipped rows the preview lists before saying "and N more". */
const PREVIEW_REASONS = 8;

/** Rows of the CSV template, for the example table (header first). */
function templateRows(): string[][] {
  return csvTemplate()
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(','));
}

export function createImportPanel(store: Store, download: Download, opts: ImportOptions = {}): ImportPanel {
  const textarea = h('textarea', {
    id: 'import-text',
    class: 'input input--area',
    rows: 5,
    spellcheck: 'false',
    placeholder: templateRows().map((r) => r.join(',')).join('\n'),
  });
  const file = h('input', { id: 'import-file', type: 'file', accept: '.json,.csv,application/json,text/csv', class: 'dropzone__input' });
  const drop = h('label', { class: 'dropzone', for: 'import-file' },
    h('span', { class: 'dropzone__title' }, 'Drop a .csv or .json file here'),
    h('span', { class: 'dropzone__or' }, 'or choose a file'),
    file,
  );
  const status = h('div', { class: 'import-status', role: 'status' });
  const preview = h('div', { class: 'import-preview', role: 'status', hidden: true });
  const checkBtn = h('button', { type: 'button', class: 'btn btn--primary' }, 'Check import');
  let fileName = '';
  /** The parsed schedule waiting for the user's confirmation. Nothing in the store changes until Replace. */
  let pending: Schedule | null = null;
  /** The schedule revision the status message belongs to; a later change makes it stale. */
  let stamp = store.state.revision;
  store.subscribe(() => {
    if (store.state.revision === stamp || !status.textContent) return;
    clear(status);
    status.className = 'import-status';
  });

  function clearPreview(): void {
    pending = null;
    preview.hidden = true;
    clear(preview);
  }

  async function readFile(f: File): Promise<void> {
    fileName = f.name;
    if (f.size > MAX_IMPORT_BYTES) {
      showErrors([{ location: 'file', message: 'Import exceeds the 1 MB limit (1,048,576 bytes).' }]);
      return;
    }
    textarea.value = await f.text();
    run();
  }
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (f) void readFile(f);
  });
  drop.addEventListener('dragover', (ev) => {
    ev.preventDefault();
    drop.classList.add('dropzone--over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('dropzone--over'));
  drop.addEventListener('drop', (ev) => {
    ev.preventDefault();
    drop.classList.remove('dropzone--over');
    const f = ev.dataTransfer?.files?.[0];
    if (f) void readFile(f);
  });
  textarea.addEventListener('input', () => {
    fileName = '';
    clearPreview();
  });
  checkBtn.addEventListener('click', run);

  function showErrors(errors: { location: string; message: string }[]): void {
    clearPreview();
    clear(status);
    stamp = store.state.revision;
    status.className = 'import-status import-status--error';
    append(status, [
      h('p', {}, h('strong', {}, `Import failed with ${errors.length} error${errors.length === 1 ? '' : 's'}. `), 'Your schedule was not changed.'),
      h('ul', { class: 'error-list' }, errors.slice(0, 50).map((e) => h('li', {}, h('code', {}, e.location), ` ${e.message}`))),
      errors.length > 50 ? h('p', { class: 'small' }, `${errors.length - 50} more not shown.`) : null,
    ]);
  }

  /** Parse the text and show what would happen. The store is not touched. */
  function run(): void {
    clear(status);
    status.className = 'import-status';
    const result = importAuto(textarea.value, fileName);
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    pending = result.schedule;
    const p = store.previewSchedule(result.schedule);
    const found = `${p.found} appointment${p.found === 1 ? '' : 's'} found`;
    const skipped = p.skipped.length ? `, ${p.skipped.length} skipped` : '';
    const replace = h('button', { type: 'button', class: 'btn btn--primary' }, 'Replace my schedule');
    const cancel = h('button', { type: 'button', class: 'btn' }, 'Cancel');
    replace.addEventListener('click', confirmImport);
    cancel.addEventListener('click', () => {
      clearPreview();
      checkBtn.focus();
    });
    clear(preview);
    append(preview, [
      h('p', { class: 'import-preview__count' }, h('strong', {}, `${found}${skipped}.`), ' Nothing has changed yet.'),
      p.normalised ? h('p', { class: 'small muted' }, `${p.normalised} zone name${p.normalised === 1 ? '' : 's'} will be written in the canonical spelling.`) : null,
      p.skipped.length
        ? h('div', {},
            h('p', { class: 'small' }, `Skipped rows stay in the list, marked as excluded, until you fix or remove them:`),
            h('ul', { class: 'error-list' },
              p.skipped.slice(0, PREVIEW_REASONS).map((s) => h('li', {}, h('strong', {}, s.title), `: ${s.reason}`)),
              p.skipped.length > PREVIEW_REASONS ? h('li', {}, `and ${p.skipped.length - PREVIEW_REASONS} more`) : null,
            ),
          )
        : null,
      h('div', { class: 'btn-row' }, replace, cancel),
    ]);
    preview.hidden = false;
  }

  function confirmImport(): void {
    if (!pending) return;
    const schedule = pending;
    clearPreview();
    store.replaceSchedule(schedule, 'imported');
    clear(status);
    status.className = 'import-status import-status--ok';
    const excluded = store.state.rows.filter((r) => Object.keys(r.errors).length);
    const n = schedule.length;
    const imported = `Imported ${n} appointment${n === 1 ? '' : 's'}.`;
    const k = store.state.normalised;
    const fixed = k ? ` ${k} zone name${k === 1 ? ' was' : 's were'} normalised to ${k === 1 ? 'its' : 'their'} canonical spelling.` : '';
    status.textContent = excluded.length
      ? `${imported}${fixed} ${excluded.length} excluded: ${Object.values(excluded[0].errors)[0]} Fix or remove ${excluded.length === 1 ? 'it' : 'them'} in What moves.`
      : `${imported}${fixed} The comparison is updated.`;
    stamp = store.state.revision;
    opts.onReplaced?.();
  }

  const exportSchedule = (format: 'json' | 'csv') => {
    const schedule = store.validSchedule();
    download({
      filename: `timequake-schedule.${format}`,
      mime: format === 'json' ? 'application/json' : 'text/csv',
      body: format === 'json' ? toJson(schedule) : toCsv(schedule),
    });
  };

  const [header, ...examples] = templateRows();
  const example = h('table', { class: 'example' },
    h('caption', { class: 'sr-only' }, 'An example of the columns, one row per appointment'),
    h('thead', {}, h('tr', {}, header.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, examples.map((r) => h('tr', {}, r.map((c) => h('td', { class: 'num' }, c))))),
  );

  const toggle = h('button', { type: 'button', class: 'btn', 'aria-expanded': 'false', 'aria-controls': 'import-panel' }, 'Use my own schedule');
  const panel = h('div', { class: 'import', id: 'import-panel', role: 'region', 'aria-labelledby': 'import-heading', hidden: true },
    h('h3', { class: 'import__title', id: 'import-heading' }, 'Use my own schedule'),
    h('p', { class: 'import__lead' }, 'Drop in a file or paste your appointments. You will see what was found before anything changes.'),
    h('div', { class: 'import__grid' },
      drop,
      h('div', { class: 'field' }, h('label', { for: 'import-text', class: 'field__label' }, 'Or paste CSV or JSON'), textarea),
    ),
    h('div', { class: 'import__format' },
      h('p', { class: 'small' }, `One row per appointment, with these columns. Up to ${MAX_APPOINTMENTS} appointments or 1 MB. JSON works too: {"appointments":[{"id","title","date","time","zone"}]}.`),
      example,
      h('button', { type: 'button', class: 'btn btn--small', onclick: () => download({ filename: 'timequake-template.csv', mime: 'text/csv', body: csvTemplate() }) }, 'Download CSV template'),
    ),
    h('div', { class: 'import__actions' }, checkBtn),
    preview,
    status,
    h('div', { class: 'import__export', role: 'group', 'aria-label': 'Export current schedule' },
      h('span', { class: 'import__export-label' }, 'Export current schedule'),
      h('button', { type: 'button', class: 'btn btn--small btn--quiet', onclick: () => exportSchedule('json') }, 'Export as JSON'),
      h('button', { type: 'button', class: 'btn btn--small btn--quiet', onclick: () => exportSchedule('csv') }, 'Export as CSV'),
    ),
  );

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(panel.hidden === true));
  panel.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    setOpen(false);
    toggle.focus();
  });

  return { toggle, panel };
}

export function mountReportStep(root: HTMLElement, store: Store, download: Download, now: () => Date): void {
  const formats: [ReportFormat, string][] = [
    ['markdown', 'Markdown'],
    ['csv', 'CSV'],
    ['json', 'JSON'],
  ];
  const select = h('select', { id: 'report-format', class: 'input input--inline' },
    formats.map(([fmt, label]) => h('option', { value: fmt }, label)),
  );
  const button = h('button', { type: 'button', class: 'btn btn--primary', id: 'download-report' }, 'Download report');
  const hint = h('p', { class: 'export__hint', id: 'export-hint' }, 'There are no valid appointments to report yet. Add or import one in Your schedule.');
  button.addEventListener('click', () => {
    const c = store.state.comparison;
    if (!c || !c.entries.length) return;
    download(toReport(c, { a: store.datasetA.provenance, b: store.datasetB.provenance }, now().toISOString(), select.value as ReportFormat, store.state.analysis!, store.diff));
  });
  root.append(
    h('p', { class: 'step__lede', id: 'report-desc' },
      'The report lists every appointment with its UTC time under both releases, whether and by how much it moves, and the data sources (package versions and checksums).'),
    h('div', { class: 'export' },
      h('div', { class: 'field field--format' }, h('label', { for: 'report-format', class: 'field__label' }, 'Report format'), select),
      button,
    ),
    hint,
  );
  const render = () => {
    const c = store.state.comparison;
    const disabled = c === null || c.entries.length === 0;
    button.disabled = disabled;
    button.setAttribute('aria-describedby', disabled ? 'report-desc export-hint' : 'report-desc');
    hint.hidden = !disabled;
  };
  store.subscribe(render);
  render();
}
