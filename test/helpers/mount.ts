import { mountApp } from '../../src/ui/app';
import { commonZones, datasetA, datasetB } from '../../src/data/loader';
import type { ReportFile } from '../../src/core/report';

export function mount(opts: { reducedMotion?: boolean; autoplay?: boolean; wide?: boolean } = {}) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app')!;
  const downloads: ReportFile[] = [];
  const store = mountApp(root, {
    datasetA,
    datasetB,
    common: commonZones,
    download: (f) => downloads.push(f),
    now: () => new Date('2026-01-15T12:00:00.000Z'),
    reducedMotion: () => opts.reducedMotion ?? false,
    autoplay: opts.autoplay,
    wide: () => opts.wide ?? true,
  });
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const $$ = <T extends Element = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const button = (text: string) =>
    $$<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === text)!;
  const input = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const timelineButtons = () => $$<HTMLButtonElement>('.appt__select[data-id]');
  return { root, store, downloads, $, $$, button, input, timelineButtons };
}
