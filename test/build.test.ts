import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { datasetA, datasetB } from '../src/data/loader';

const root = resolve(__dirname, '..');
const outDir = join(root, '.test-tmp', 'dist');

afterAll(() => rmSync(join(root, '.test-tmp'), { recursive: true, force: true }));

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}

describe('Production build', () => {
  it('emits static HTML, CSS, and JS with both datasets and no server code', async () => {
    await build({ root, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
    const files = walk(outDir).map((f) => f.slice(outDir.length + 1).replace(/\\/g, '/'));
    expect(files).toContain('index.html');
    expect(files.some((f) => f.endsWith('.css'))).toBe(true);
    const js = files.filter((f) => f.endsWith('.js'));
    expect(js.length).toBeGreaterThan(0);
    expect(files.every((f) => /\.(html|css|js|json|svg|txt|woff2)$/.test(f))).toBe(true);

    const bundle = js.map((f) => readFileSync(join(outDir, f), 'utf8')).join('\n');
    expect(bundle).toContain(datasetA.provenance.sha256);
    expect(bundle).toContain(datasetB.provenance.sha256);
    expect(bundle).toContain('MST7');

    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    expect(html).toMatch(/src="\.\/assets\/[^"]+\.js"/);
    expect(existsSync(join(outDir, 'server.js'))).toBe(false);
  });
});
