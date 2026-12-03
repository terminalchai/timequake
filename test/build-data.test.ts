import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildDatasets, loadConfig, main, parseLinks, DataBuilderError, type WheelSpec } from '../scripts/build-data';
import { expandBundle } from '../src/core/bundle';

const root = resolve(__dirname, '..');
const tmp = join(root, '.test-tmp', 'build-data');
const realWheel = readFileSync(join(root, 'vendor/tzdata/tzdata-2026.1-py2.py3-none-any.whl'));
const vancouver = unzipSync(realWheel, { filter: (f) => f.name === 'tzdata/zoneinfo/America/Vancouver' })[
  'tzdata/zoneinfo/America/Vancouver'
];

function fixtureWheel(name: string, label: string, extra: Record<string, Uint8Array> = {}, zi = ''): WheelSpec {
  const bytes = zipSync({
    'tzdata/__init__.py': strToU8(`__version__ = "9999.1"\nIANA_VERSION = "${label}"\n`),
    'tzdata/zoneinfo/tzdata.zi': strToU8(`# version ${label}\n${zi}`),
    'tzdata/zoneinfo/America/Vancouver': vancouver,
    'tzdata/zoneinfo/notes.txt': strToU8('not a TZif file'),
    ...extra,
  });
  writeFileSync(join(tmp, name), bytes);
  return {
    file: name,
    label,
    version: '9999.1',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    sourceUrl: 'https://example.invalid/fixture',
  };
}

beforeAll(() => mkdirSync(tmp, { recursive: true }));
afterAll(() => rmSync(join(root, '.test-tmp'), { recursive: true, force: true }));

const isTzif = (b: Uint8Array) => b.length >= 4 && b[0] === 0x54 && b[1] === 0x5a && b[2] === 0x69 && b[3] === 0x66;

describe('Data_Builder', () => {
  const base = () => ({ projectRoot: root, vendorDir: tmp, outDir: join(tmp, 'out'), common: ['America/Vancouver'] });

  it('builds every TZif file of a verified fixture wheel, links included, and ignores other files', () => {
    const spec = fixtureWheel('ok.whl', '2099z', { 'tzdata/zoneinfo/US/Pacific': vancouver }, 'L America/Vancouver US/Pacific\n');
    const { datasets, tzifCounts, bundle } = buildDatasets({ ...base(), wheels: [spec] });
    expect(datasets[0].provenance).toMatchObject({ release: '2099z', sha256: spec.sha256, ziHeader: '# version 2099z' });
    expect(Object.keys(datasets[0].zones)).toEqual(['America/Vancouver', 'US/Pacific']);
    expect(tzifCounts).toEqual([2]);
    expect(datasets[0].zones['US/Pacific']).toBe(datasets[0].zones['America/Vancouver']);
    expect(datasets[0].links).toEqual({ 'US/Pacific': 'America/Vancouver' });
    expect(bundle.shapes).toHaveLength(1);
  });

  it('fails with a message naming the artifact on a hash mismatch', () => {
    const spec = { ...fixtureWheel('bad-hash.whl', '2099z'), sha256: '0'.repeat(64) };
    expect(() => buildDatasets({ ...base(), wheels: [spec] })).toThrow(DataBuilderError);
    expect(() => buildDatasets({ ...base(), wheels: [spec] })).toThrow(/SHA-256 mismatch for bad-hash\.whl/);
  });

  it('fails with a message naming both labels on a release mismatch', () => {
    const spec = { ...fixtureWheel('bad-label.whl', '2099y'), label: '2099z' };
    expect(() => buildDatasets({ ...base(), wheels: [spec] })).toThrow(/expected 2099z, artifact reports 2099y/);
  });

  it('fails when a common zone is missing from a release', () => {
    const spec = fixtureWheel('common.whl', '2099z');
    expect(() => buildDatasets({ ...base(), common: ['Nowhere/Land'], wheels: [spec] })).toThrow(/common zone Nowhere\/Land not found/);
  });

  it('refuses to write outside the project directory', () => {
    const spec = fixtureWheel('ok2.whl', '2099z');
    expect(() => buildDatasets({ ...base(), outDir: resolve(root, '..', 'escape'), wheels: [spec] })).toThrow(/outside the project/);
  });

  it('CLI entry exits non-zero on failure', () => {
    const projectRoot = join(tmp, 'proj');
    mkdirSync(join(projectRoot, 'scripts'), { recursive: true });
    mkdirSync(join(projectRoot, 'vendor', 'tzdata'), { recursive: true });
    writeFileSync(join(projectRoot, 'vendor', 'tzdata', 'w.whl'), 'not a wheel');
    writeFileSync(
      join(projectRoot, 'scripts', 'expected-hashes.json'),
      JSON.stringify([{ file: 'w.whl', label: '2026a', version: '2026.1', sha256: '0'.repeat(64), sourceUrl: '' }]),
    );
    writeFileSync(join(projectRoot, 'scripts', 'zones.json'), '["America/Vancouver"]');
    const errors: string[] = [];
    const orig = console.error;
    console.error = (m: string) => errors.push(m);
    try {
      expect(main(projectRoot)).toBe(1);
    } finally {
      console.error = orig;
    }
    expect(errors.join('\n')).toContain('w.whl');
  });

  it('parses link declarations', () => {
    expect(parseLinks('# version x\nZ A 1\nL Asia/Kolkata Asia/Calcutta\nL Etc/GMT GMT\n')).toEqual({
      'Asia/Calcutta': 'Asia/Kolkata',
      GMT: 'Etc/GMT',
    });
  });
});

describe('Data_Builder on the pinned wheels', () => {
  const cfg = loadConfig(root);
  const outDir = join(tmp, 'regen');
  let result: ReturnType<typeof buildDatasets>;
  beforeAll(() => {
    result = buildDatasets({ ...cfg, outDir });
  });

  it('compiles as many Names as there are TZif files in each wheel (counted here, not hardcoded)', () => {
    cfg.wheels.forEach((spec, i) => {
      const files = unzipSync(readFileSync(join(cfg.vendorDir, spec.file)), { filter: (f) => f.name.startsWith('tzdata/zoneinfo/') });
      const names = Object.keys(files).filter((n) => isTzif(files[n])).map((n) => n.slice('tzdata/zoneinfo/'.length));
      expect(names.length).toBeGreaterThan(300);
      expect(result.tzifCounts[i]).toBe(names.length);
      expect(Object.keys(result.datasets[i].zones).sort()).toEqual(names.sort());
    });
  });

  it('gives every alias the same data as its target, for every link of each release', () => {
    cfg.wheels.forEach((spec, i) => {
      const files = unzipSync(readFileSync(join(cfg.vendorDir, spec.file)), { filter: (f) => f.name === 'tzdata/zoneinfo/tzdata.zi' });
      const zi = strFromU8(files['tzdata/zoneinfo/tzdata.zi']);
      const links = [...zi.matchAll(/^L (\S+) (\S+)$/gm)].map((m) => [m[2], m[1]] as const);
      expect(links.length).toBeGreaterThan(100);
      const ds = result.datasets[i];
      for (const [alias, target] of links) {
        expect(ds.zones[alias], alias).toBeDefined();
        expect(ds.zones[alias], alias).toEqual(ds.zones[target]);
      }
      expect(ds.links).toEqual(Object.fromEntries(links.sort(([p], [q]) => (p < q ? -1 : 1))));
    });
  });

  it('keeps the hashes and labels of the pinned releases', () => {
    expect(result.datasets.map((d) => d.provenance.release)).toEqual(['2026a', '2026b']);
    expect(result.datasets.map((d) => d.provenance.sha256)).toEqual(cfg.wheels.map((w) => w.sha256));
  });

  it('reproduces the committed bundle byte-for-byte from the pinned wheels', () => {
    expect(readFileSync(join(outDir, 'tzdata.json'), 'utf8')).toBe(readFileSync(join(root, 'src', 'data', 'tzdata.json'), 'utf8'));
  });

  it('expands the bundle to the same datasets', () => {
    expect(expandBundle(result.bundle)).toEqual(result.datasets);
  });
});
