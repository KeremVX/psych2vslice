import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateOutputs } from '../src/converters/validateOutput';
import type { OutputFile } from '../src/types/project';
import { buildPsychMod } from './fixtures';
import { convert, diagnostics } from './helpers';

const json = (path: string, value: unknown): OutputFile => ({ path, type: 'text', group: 'metadata', language: 'json', content: JSON.stringify(value) });

const goodMeta = {
  version: '2.2.2',
  songName: 'X',
  artist: 'Y',
  timeFormat: 'ms',
  timeChanges: [{ t: 0, bpm: 120 }],
  playData: { difficulties: ['normal'], characters: { player: 'bf', opponent: 'dad' }, stage: 'mainStage', ratings: { normal: 3 }, previewStart: 0, previewEnd: 1000 },
};
const goodChart = { version: '2.0.0', scrollSpeed: { normal: 2 }, events: [], notes: { normal: [{ t: 0, d: 0, l: 0 }] } };

describe('output validation', () => {
  it('finds nothing to complain about in a clean conversion', async () => {
    const { result } = await convert(buildPsychMod());
    assert.deepEqual(diagnostics(result, undefined, 'validate'), []);
  });

  it('accepts a minimal valid song', () => {
    const files = [json('data/songs/x/x-metadata.json', goodMeta), json('data/songs/x/x-chart.json', goodChart)];
    assert.deepEqual(validateOutputs(files), []);
  });

  it('flags broken metadata and charts with the generated file as target', () => {
    const meta = { ...goodMeta, playData: { ...goodMeta.playData, difficulties: ['normal', 'hard'], previewEnd: 0 }, timeChanges: [{ t: 50, bpm: 0 }] };
    const chart = { ...goodChart, notes: { normal: [{ t: 5, d: 0, l: 0 }, { t: 1, d: 9, l: 0 }] } };
    const found = validateOutputs([json('data/songs/x/x-metadata.json', meta), json('data/songs/x/x-chart.json', chart)]);
    const text = found.map((d) => `${d.severity}: ${d.message}`).join('\n');
    assert.match(text, /first time change must start at t = 0/);
    assert.match(text, /no Freeplay rating for "hard"/);
    assert.match(text, /preview ends before it starts/);
    assert.match(text, /difficulty "hard" has no notes/);
    assert.match(text, /invalid note/);
    assert.ok(found.every((d) => d.scope === 'validate' && d.output?.startsWith('data/songs/x/')));
  });

  it('rejects old Polymod api versions and malformed JSON', () => {
    const found = validateOutputs([
      json('_polymod_meta.json', { title: 'a', description: 'b', api_version: '0.5.0', mod_version: '1.0.0', license: 'MIT' }),
      { path: 'data/levels/broken.json', type: 'text', group: 'level', language: 'json', content: '{ nope' },
    ]);
    assert.ok(found.some((d) => /older than 0\.6\.3/.test(d.message)));
    assert.ok(found.some((d) => /not valid JSON/.test(d.message)));
  });

  it('warns about characters without sing animations', () => {
    const found = validateOutputs([json('data/characters/c.json', { assetPath: 'a/b', animations: [{ name: 'singLEFT' }] })]);
    assert.ok(found.some((d) => /no "idle" animation/.test(d.message)));
    assert.ok(found.some((d) => /singDOWN, singUP, singRIGHT/.test(d.message)));
  });
});
