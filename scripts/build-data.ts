/**
 * Data_Builder: verifies the pinned tzdata wheels and compiles every zone in
 * them (canonical zones and links) into one JSON bundle used by the app.
 *
 * Reads only local files and writes only inside the project directory.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { parseTzif } from '../src/core/tzif';
import { expandBundle } from '../src/core/bundle';
import type { Bundle, Dataset, ZoneData } from '../src/core/types';

export interface WheelSpec {
  /** Wheel file name inside `vendorDir`. */
  file: string;
  /** Expected IANA release label, e.g. "2026a". */
  label: string;
  /** Python package version, e.g. "2026.1". */
  version: string;
  sha256: string;
  sourceUrl: string;
}

export interface BuildOptions {
  projectRoot: string;
  vendorDir: string;
  outDir: string;
  wheels: WheelSpec[];
  /** The short list of common zones for the picker. Each must exist in every release. */
  common: string[];
  log?: (msg: string) => void;
}

export class DataBuilderError extends Error {
  override name = 'DataBuilderError';
}

const ZONEINFO = 'tzdata/zoneinfo/';
export const BUNDLE_FILE = 'tzdata.json';

function assertInside(root: string, target: string): void {
  const rel = relative(resolve(root), resolve(target));
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new DataBuilderError(`Refusing to write outside the project: ${target}`);
  }
}

/** Release label from tzdata/__init__.py (IANA_VERSION). */
function readLabel(files: Record<string, Uint8Array>, artifact: string): string {
  const init = files['tzdata/__init__.py'];
  if (!init) throw new DataBuilderError(`${artifact}: tzdata/__init__.py not found`);
  const m = /IANA_VERSION\s*=\s*"([^"]+)"/.exec(strFromU8(init));
  if (!m) throw new DataBuilderError(`${artifact}: IANA_VERSION not found in tzdata/__init__.py`);
  return m[1];
}

function readZi(files: Record<string, Uint8Array>, artifact: string): string {
  const zi = files[`${ZONEINFO}tzdata.zi`];
  if (!zi) throw new DataBuilderError(`${artifact}: tzdata/zoneinfo/tzdata.zi not found`);
  return strFromU8(zi);
}

/** `L <target> <alias>` lines of tzdata.zi. */
export function parseLinks(zi: string): Record<string, string> {
  const links: Record<string, string> = {};
  for (const line of zi.split('\n')) {
    if (!line.startsWith('L ')) continue;
    const [, target, alias] = line.trim().split(/\s+/);
    if (target && alias) links[alias] = target;
  }
  return Object.fromEntries(Object.entries(links).sort(([p], [q]) => (p < q ? -1 : 1)));
}

function isTzif(b: Uint8Array): boolean {
  return b.length >= 4 && b[0] === 0x54 && b[1] === 0x5a && b[2] === 0x69 && b[3] === 0x66;
}

export interface BuildResult {
  /** One Dataset per wheel, expanded from the bundle that was written. */
  datasets: Dataset[];
  bundle: Bundle;
  written: string[];
  /** Number of TZif files read from each wheel, in wheel order. */
  tzifCounts: number[];
}

export function buildDatasets(opts: BuildOptions): BuildResult {
  const log = opts.log ?? (() => {});
  assertInside(opts.projectRoot, opts.outDir);
  const shapes: ZoneData[] = [];
  const shapeIndex = new Map<string, number>();
  const releases: Bundle['releases'] = [];
  const tzifCounts: number[] = [];

  for (const spec of opts.wheels) {
    const path = join(opts.vendorDir, spec.file);
    let bytes: Uint8Array;
    try {
      bytes = readFileSync(path);
    } catch {
      throw new DataBuilderError(`Source artifact not found: ${spec.file} (run "npm run data:fetch")`);
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== spec.sha256.toLowerCase()) {
      throw new DataBuilderError(
        `SHA-256 mismatch for ${spec.file}: expected ${spec.sha256}, got ${sha256}`,
      );
    }
    const files = unzipSync(bytes, { filter: (f) => f.name === 'tzdata/__init__.py' || f.name.startsWith(ZONEINFO) });
    const label = readLabel(files, spec.file);
    if (label !== spec.label) {
      throw new DataBuilderError(
        `Release label mismatch for ${spec.file}: expected ${spec.label}, artifact reports ${label}`,
      );
    }
    const zi = readZi(files, spec.file);
    const ziHeader = zi.split('\n')[0];
    if (!ziHeader.startsWith(`# version ${spec.label}`)) {
      throw new DataBuilderError(
        `Release label mismatch for ${spec.file}: expected ${spec.label}, tzdata.zi reports "${ziHeader}"`,
      );
    }

    const names: Record<string, number> = {};
    let count = 0;
    for (const file of Object.keys(files).sort()) {
      if (!file.startsWith(ZONEINFO) || !isTzif(files[file])) continue;
      const name = file.slice(ZONEINFO.length);
      const data = parseTzif(files[file]);
      const key = JSON.stringify(data);
      let i = shapeIndex.get(key);
      if (i === undefined) {
        i = shapes.length;
        shapes.push(data);
        shapeIndex.set(key, i);
      }
      names[name] = i;
      count += 1;
    }
    for (const zone of opts.common) {
      if (!(zone in names)) throw new DataBuilderError(`${spec.file}: common zone ${zone} not found`);
    }
    tzifCounts.push(count);
    releases.push({
      provenance: {
        release: label,
        sourcePackage: 'tzdata',
        sourceVersion: spec.version,
        sourceUrl: spec.sourceUrl,
        sha256,
        ziHeader,
      },
      links: parseLinks(zi),
      names,
    });
    log(`${spec.file}: sha256 ok, release ${label}, ${count} zone files`);
  }

  const bundle: Bundle = { format: 1, common: [...opts.common], shapes, releases };
  const out = join(opts.outDir, BUNDLE_FILE);
  assertInside(opts.projectRoot, out);
  mkdirSync(opts.outDir, { recursive: true });
  const text = JSON.stringify(bundle) + '\n';
  writeFileSync(out, text);
  log(`${shapes.length} distinct compiled zones -> ${relative(opts.projectRoot, out)} (${text.length} bytes)`);
  const datasets = expandBundle(bundle);

  if (datasets.length === 2) {
    const [a, b] = datasets;
    const names = new Set([...Object.keys(a.zones), ...Object.keys(b.zones)]);
    const changed = [...names].filter((z) => a.zones[z] !== b.zones[z]).sort();
    log(`Names whose compiled data differs or that exist in only one release (${a.provenance.release} -> ${b.provenance.release}): ${changed.join(', ') || '(none)'}`);
  }
  return { datasets, bundle, written: [out], tzifCounts };
}

export function loadConfig(projectRoot: string): BuildOptions {
  const scripts = join(projectRoot, 'scripts');
  const wheels = JSON.parse(readFileSync(join(scripts, 'expected-hashes.json'), 'utf8')) as WheelSpec[];
  const common = JSON.parse(readFileSync(join(scripts, 'zones.json'), 'utf8')) as string[];
  return {
    projectRoot,
    vendorDir: join(projectRoot, 'vendor', 'tzdata'),
    outDir: join(projectRoot, 'src', 'data'),
    wheels,
    common,
  };
}

export function main(projectRoot: string): number {
  try {
    buildDatasets({ ...loadConfig(projectRoot), log: (m) => console.log(m) });
    return 0;
  } catch (err) {
    console.error(`data:build failed: ${(err as Error).message}`);
    return 1;
  }
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isEntry) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  process.exitCode = main(root);
}
