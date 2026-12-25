import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import JSZip from 'jszip';
import { convertProject, defaultSettings } from '../src/converters/convertProject';
import { buildPolymodZip } from '../src/io/exporter';
import { analyzeFiles } from '../src/io/analyze';
import { isJunk, loadZipData, MAX_ENTRIES } from '../src/io/loader';
import type { VFile } from '../src/io/vfs';
import { buildPsychMod } from './fixtures';
import { convert, outPaths } from './helpers';

async function zipOf(files: VFile[], extra: Record<string, string> = {}): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const f of files) zip.file(f.path, await f.bytes());
  for (const [path, text] of Object.entries(extra)) zip.file(path, text);
  return zip.generateAsync({ type: 'uint8array' });
}

describe('zip loader', () => {
  it('reads a Psych mod zip lazily and converts it exactly like the loose files', async () => {
    const files = buildPsychMod();
    const data = await zipOf(files);
    const loaded = await loadZipData(data);

    assert.equal(loaded.length, files.length - 1, 'junk (.DS_Store) is dropped while loading');
    const inst = loaded.find((f) => f.path === 'TestMod/songs/cool-song/Inst.ogg');
    assert.ok(inst);
    assert.equal((await inst.bytes()).byteLength, 100);
    assert.match(await loaded.find((f) => f.path === 'TestMod/pack.json')!.text(), /Test Mod/);

    const fromZip = await analyzeFiles(loaded);
    const direct = await analyzeFiles(files);
    const a = convertProject(fromZip, defaultSettings(fromZip));
    const b = convertProject(direct, defaultSettings(direct));
    assert.deepEqual(outPaths(a), outPaths(b));
    assert.deepEqual(a.stats, b.stats);
  });

  it('skips macOS resource forks and other junk', async () => {
    const data = await zipOf([], {
      '__MACOSX/Mod/._pack.json': 'x',
      'Mod/.DS_Store': 'x',
      'Mod/Thumbs.db': 'x',
      'Mod/.git/config': 'x',
      'Mod/pack.json': '{"name":"x"}',
    });
    assert.deepEqual((await loadZipData(data)).map((f) => f.path), ['Mod/pack.json']);
    assert.ok(isJunk('a/__MACOSX/b') && isJunk('x/Thumbs.db') && !isJunk('data/song/song.json'));
  });

  it('normalises Windows path separators and strips path traversal', async () => {
    const zip = new JSZip();
    zip.file('Mod\\data\\song\\song.json', '{}');
    zip.file('../../evil.json', '{}');
    const loaded = await loadZipData(await zip.generateAsync({ type: 'uint8array' }));
    for (const f of loaded) assert.ok(!f.path.includes('..') && !f.path.includes('\\') && !f.path.startsWith('/'), f.path);
  });

  it('keeps several archives apart with a prefix', async () => {
    const data = await zipOf([], { 'data/a/a.json': '{}' });
    const loaded = await loadZipData(data, 'first');
    assert.deepEqual(loaded.map((f) => f.path), ['first/data/a/a.json']);
  });

  it('rejects data that is not a zip', async () => {
    await assert.rejects(() => loadZipData(new Uint8Array([1, 2, 3, 4, 5])));
  });

  it('has a sane entry limit', () => assert.ok(MAX_ENTRIES >= 10_000));
});

describe('polymod zip export', () => {
  it('writes every converted file into a zip, wrapped in the mod folder by default', async () => {
    const { result } = await convert(buildPsychMod());
    const progress: number[] = [];
    const { bytes, fileCount, skipped } = await buildPolymodZip(result.files, { folder: 'test-mod', onProgress: (p) => progress.push(p) });

    // Freeplay icons are drawn on a canvas, which does not exist in Node: the producer returns null and is skipped.
    assert.deepEqual(skipped, ['images/freeplay/icons/custom-dadpixel.png']);
    assert.equal(fileCount, result.files.length - 1);

    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    assert.equal(names.length, fileCount);
    assert.ok(names.every((n) => n.startsWith('test-mod/')));
    assert.ok(names.includes('test-mod/_polymod_meta.json'));
    assert.equal(JSON.parse(await zip.file('test-mod/_polymod_meta.json')!.async('string')).api_version, '0.8.0');
    assert.equal((await zip.file('test-mod/songs/cool-song/Inst.ogg')!.async('uint8array')).byteLength, 100);

    assert.ok(progress.length > 0 && progress.every((p) => p >= 0 && p <= 100));
    assert.deepEqual(progress, [...progress].sort((a, b) => a - b), 'progress never goes backwards');
  });

  it('can write the mod at the zip root', async () => {
    const { result } = await convert(buildPsychMod());
    const { bytes } = await buildPolymodZip(result.files);
    const zip = await JSZip.loadAsync(bytes);
    assert.ok(zip.file('_polymod_meta.json'));
    assert.ok(zip.file('data/levels/test-mod.json'));
  });

  it('round-trips: the exported zip contains exactly the converted text files', async () => {
    const { result } = await convert(buildPsychMod());
    const { bytes } = await buildPolymodZip(result.files);
    const zip = await JSZip.loadAsync(bytes);
    for (const f of result.files) {
      if (f.type !== 'text') continue;
      assert.equal(await zip.file(f.path)!.async('string'), f.content, f.path);
    }
  });
});
