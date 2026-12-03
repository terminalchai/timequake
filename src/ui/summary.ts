import { OUTCOME_LABEL, OUTCOME_ORDER, summarySentence, type OutcomeKind } from '../core/analysis';
import type { Store, ListFilter } from './store';
import { h } from './dom';
import { rollText } from './motion';

/** One line on what each result means. Plain words, no counts. */
export const TILE_MEANING: Record<OutcomeKind, string> = {
  moves: 'The meeting lands at a different moment in UTC.',
  recheck: 'Same moment, but the local time is skipped or repeated differently.',
  elsewhere: 'Same moment, but a clock in another zone of your schedule reads differently.',
  same: 'Nothing differs for this appointment or the zones it is seen from.',
};

export interface Summary {
  root: HTMLElement;
  /** Focus the tile (or the "All" control) of a filter. */
  focusTile: (filter: ListFilter) => void;
}

/**
 * The results summary: the verdict sentence and four tiles that are also the filter. Counts come from the
 * analysis; a changed count rolls in. Amber marks moves and cyan marks a check or a shift elsewhere, always
 * next to the tile's text.
 */
export function mountSummary(host: HTMLElement, store: Store): Summary {
  const verdict = h('p', { class: 'results__verdict' });
  const tiles = new Map<ListFilter, { button: HTMLButtonElement; n: HTMLElement }>();
  const group = h('div', { class: 'tiles', role: 'group', 'aria-label': 'Show appointments by result' });
  for (const kind of OUTCOME_ORDER) {
    const n = h('span', { class: 'tile__n num' }, '0');
    const button = h('button', { type: 'button', class: `tile tile--${kind}`, 'data-filter': kind, 'aria-pressed': 'false' },
      n,
      h('span', { class: 'tile__label' }, OUTCOME_LABEL[kind]),
      h('span', { class: 'tile__meaning' }, TILE_MEANING[kind]),
    );
    button.addEventListener('click', () => store.setFilter(store.state.filter === kind ? 'all' : kind));
    tiles.set(kind, { button, n });
    group.append(button);
  }
  const all = h('button', { type: 'button', class: 'btn btn--small tiles__all', 'data-filter': 'all', 'aria-pressed': 'true' }, 'Show all');
  all.addEventListener('click', () => store.setFilter('all'));
  const root = h('div', { class: 'results__summary', id: 'results-summary', tabindex: '-1', role: 'region', 'aria-label': 'Results for your schedule' },
    verdict,
    group,
    all,
  );
  host.append(root);

  const shown = new Map<ListFilter, string>();
  const setCount = (el: HTMLElement, key: ListFilter, value: number) => {
    const next = String(value);
    const prev = shown.get(key);
    shown.set(key, next);
    if (prev === undefined || prev === next) {
      el.textContent = next;
      return;
    }
    el.replaceChildren(...rollText(prev, next));
  };

  function render(): void {
    const an = store.state.analysis;
    const counts = an?.counts ?? { moves: 0, recheck: 0, elsewhere: 0, same: 0 };
    const total = an?.total ?? 0;
    verdict.textContent = summarySentence(counts, total);
    verdict.classList.toggle('results__verdict--shift', counts.moves > 0);
    for (const kind of OUTCOME_ORDER) {
      const t = tiles.get(kind)!;
      setCount(t.n, kind, counts[kind]);
      t.button.setAttribute('aria-pressed', String(store.state.filter === kind));
      t.button.classList.toggle('tile--zero', counts[kind] === 0);
    }
    all.textContent = `Show all (${store.state.rows.length})`;
    all.setAttribute('aria-pressed', String(store.state.filter === 'all'));
  }
  store.subscribe(render);
  render();

  return {
    root,
    focusTile(filter) {
      (filter === 'all' ? all : tiles.get(filter)?.button)?.focus();
    },
  };
}
