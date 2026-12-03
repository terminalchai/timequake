import type { Bundle, Dataset } from './types';

/** Expand the generated bundle into one Dataset per release. Names that share a compiled zone share one object. */
export function expandBundle(bundle: Bundle): Dataset[] {
  return bundle.releases.map((r) => {
    const zones: Dataset['zones'] = {};
    for (const [name, i] of Object.entries(r.names)) zones[name] = bundle.shapes[i];
    return { provenance: r.provenance, zones, links: r.links };
  });
}
