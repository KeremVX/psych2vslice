import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { memoryFile } from '../src/io/vfs';
import { buildPsychMod, coolSongChart, fakeOgg, PNG_1X1 } from './fixtures';
import { convert, diagnostics, jsonOf, outPaths, withFile, withoutFiles } from './helpers';

/** V-Slice parses its JSON strictly, so only documented fields may ever be written. */
const SCHEMA = {
  metadata: ['version', 'songName', 'artist', 'charter', 'timeFormat', 'timeChanges', 'playData', 'generatedBy'],
  timeChange: ['t', 'bpm', 'n', 'd', 'bt'],
  playData: ['songVariations', 'difficulties', 'characters', 'stage', 'noteStyle', 'ratings', 'album', 'previewStart', 'previewEnd'],
  songCharacters: ['player', 'girlfriend', 'opponent', 'instrumental', 'altInstrumentals'],
  chart: ['version', 'scrollSpeed', 'events', 'notes', 'generatedBy'],
  note: ['t', 'd', 'l', 'k'],
  event: ['t', 'e', 'v'],
  level: ['version', 'name', 'titleAsset', 'background', 'songs', 'visible', 'props'],
  character: ['version', 'name', 'renderType', 'assetPath', 'scale', 'healthIcon', 'singTime', 'danceEvery', 'startingAnimation', 'offsets', 'cameraOffsets', 'flipX', 'isPixel', 'animations'],
  healthIcon: ['id', 'isPixel', 'offsets'],
  animation: ['name', 'prefix', 'frameIndices', 'offsets', 'looped', 'frameRate', 'flipX', 'flipY'],
  stage: ['version', 'name', 'cameraZoom', 'props', 'characters'],
  stageProp: ['name', 'assetPath', 'zIndex', 'position', 'scale', 'scroll', 'alpha', 'isPixel', 'danceEvery', 'animType', 'animations', 'startingAnimation'],
  stageCharacter: ['zIndex', 'position', 'cameraOffsets', 'scale', 'alpha'],
  polymod: ['title', 'description', 'contributors', 'api_version', 'mod_version', 'license'],
};

function onlyAllowed(value: object, allowed: string[], label: string): void {
  const extra = Object.keys(value).filter((k) => !allowed.includes(k));
  assert.deepEqual(extra, [], `${label} has undocumented field(s): ${extra.join(', ')}`);
}

describe('whole-project conversion', () => {
  it('produces the expected V-Slice folder layout', async () => {
    const { result } = await convert(buildPsychMod());
    assert.deepEqual(
      outPaths(result).sort(),
      [
        '_polymod_icon.png',
        '_polymod_meta.json',
        '_psych2vslice/report.json',
        'data/characters/custom-dad.json',
        'data/levels/test-mod.json',
        'data/songs/cool-song/cool-song-chart.json',
        'data/songs/cool-song/cool-song-metadata.json',
        'data/stages/custom-stage.json',
        'images/freeplay/icons/custom-dadpixel.png',
        'images/icons/icon-custom-dad.png',
        'images/storymenu/titles/test-mod.png',
        'images/test-mod/custom-stage/bg.png',
        'music/test-mod/menu.ogg',
        'scripts/test-mod/PsychTestModAltAnimations.hxc',
        'scripts/test-mod/PsychTestModCoolSongScript.hxc',
        'scripts/test-mod/PsychTestModCustomStage.hxc',
        'scripts/test-mod/PsychTestModGlobalHelper.hxc',
        'shared/images/test-mod/characters/custom-dad.png',
        'shared/images/test-mod/characters/custom-dad.xml',
        'songs/cool-song/Inst.ogg',
        'songs/cool-song/Voices.ogg',
        'sounds/test-mod/hit.ogg',
      ],
    );
    assert.deepEqual(result.stats, { songs: 1, charts: 2, notes: 13, events: 8, characters: 1, stages: 1, scripts: 4, files: 22 });
  });

  it('never writes the same path twice and never emits junk files', async () => {
    const { result } = await convert(buildPsychMod());
    const paths = outPaths(result);
    assert.equal(new Set(paths).size, paths.length);
    assert.ok(!paths.some((p) => /DS_Store|\.frag$|\.mp4$/.test(p)));
  });

  it('writes _polymod_meta.json with the API version V-Slice accepts', async () => {
    const { result } = await convert(buildPsychMod());
    assert.deepEqual(jsonOf(result, '_polymod_meta.json'), {
      title: 'Test Mod',
      description: 'A mod used by the unit tests.',
      contributors: [],
      api_version: '0.8.0',
      mod_version: '1.0.0',
      license: 'All Rights Reserved',
    });
    const edited = await convert(buildPsychMod(), (s) => {
      s.mod.author = 'Alice';
      s.mod.title = 'Renamed';
      s.mod.apiVersion = '0.7.0';
      s.mod.license = 'MIT';
    });
    const meta = jsonOf(edited.result, '_polymod_meta.json');
    assert.deepEqual(meta.contributors, [{ name: 'Alice' }]);
    assert.equal(meta.title, 'Renamed');
    assert.equal(meta.api_version, '0.7.0');
    assert.equal(meta.license, 'MIT');
  });

  it('registers the songs in a level so they show up in Freeplay', async () => {
    const { result } = await convert(buildPsychMod());
    assert.deepEqual(jsonOf(result, 'data/levels/test-mod.json'), {
      version: '1.0.0',
      name: 'Test Mod',
      titleAsset: 'storymenu/titles/test-mod',
      background: '#F9CF51',
      songs: ['cool-song'],
      visible: false, // Freeplay only; the docs: "set visible to false and the songs will show up in Freeplay"
      props: [],
    });
  });

  it('only writes documented fields (V-Slice parses its JSON strictly)', async () => {
    const { result } = await convert(buildPsychMod(), (s) => {
      s.mod.author = 'Alice';
      s.songs['cool-song'].charter = 'Bob';
    });
    const meta = jsonOf(result, 'data/songs/cool-song/cool-song-metadata.json');
    onlyAllowed(meta, SCHEMA.metadata, 'metadata');
    meta.timeChanges.forEach((c: object) => onlyAllowed(c, SCHEMA.timeChange, 'timeChange'));
    onlyAllowed(meta.playData, SCHEMA.playData, 'playData');
    onlyAllowed(meta.playData.characters, SCHEMA.songCharacters, 'playData.characters');

    const chart = jsonOf(result, 'data/songs/cool-song/cool-song-chart.json');
    onlyAllowed(chart, SCHEMA.chart, 'chart');
    chart.events.forEach((e: object) => onlyAllowed(e, SCHEMA.event, 'event'));
    for (const notes of Object.values(chart.notes) as object[][]) notes.forEach((n) => onlyAllowed(n, SCHEMA.note, 'note'));

    onlyAllowed(jsonOf(result, 'data/levels/test-mod.json'), SCHEMA.level, 'level');

    const dad = jsonOf(result, 'data/characters/custom-dad.json');
    onlyAllowed(dad, SCHEMA.character, 'character');
    onlyAllowed(dad.healthIcon, SCHEMA.healthIcon, 'healthIcon');
    dad.animations.forEach((a: object) => onlyAllowed(a, SCHEMA.animation, 'animation'));

    const stage = jsonOf(result, 'data/stages/custom-stage.json');
    onlyAllowed(stage, SCHEMA.stage, 'stage');
    Object.values(stage.characters).forEach((c) => onlyAllowed(c as object, SCHEMA.stageCharacter, 'stage character'));

    onlyAllowed(jsonOf(result, '_polymod_meta.json'), SCHEMA.polymod, 'polymod meta');
  });

  it('leaves no dangling references between the generated files', async () => {
    const { result } = await convert(buildPsychMod());
    const paths = new Set(outPaths(result));
    const has = (p: string) => assert.ok(paths.has(p), `missing ${p}`);

    for (const p of paths) {
      if (!/^data\/characters\/.*\.json$/.test(p)) continue;
      const c = jsonOf(result, p);
      has(`shared/images/${c.assetPath}.png`);
      has(`shared/images/${c.assetPath}.xml`);
      has(`images/icons/icon-${c.healthIcon.id}.png`);
    }
    const level = jsonOf(result, 'data/levels/test-mod.json');
    has(`images/${level.titleAsset}.png`);
    for (const id of level.songs) {
      has(`data/songs/${id}/${id}-metadata.json`);
      has(`data/songs/${id}/${id}-chart.json`);
      has(`songs/${id}/Inst.ogg`);
      const meta = jsonOf(result, `data/songs/${id}/${id}-metadata.json`);
      has(`data/stages/${meta.playData.stage}.json`);
      has(`data/characters/${meta.playData.characters.opponent}.json`);
    }
    const stage = jsonOf(result, 'data/stages/custom-stage.json');
    for (const prop of stage.props) has(`shared/images/${prop.assetPath}.png`);
  });

  it('writes a report with the id map and every diagnostic', async () => {
    const { result } = await convert(buildPsychMod());
    const report = jsonOf(result, '_psych2vslice/report.json');
    assert.equal(report.generator, 'Psych2VSlice v1.0.0');
    assert.equal(report.source, 'TestMod');
    assert.equal(report.modId, 'test-mod');
    assert.deepEqual(report.songs, [{ key: 'cool-song', name: 'Cool Song', id: 'cool-song' }]);
    assert.deepEqual(report.characters, [{ psych: 'custom-dad', vslice: 'custom-dad', role: 'opponent' }]);
    assert.equal(report.diagnostics.length, result.diagnostics.length - 0 || report.diagnostics.length);
    assert.ok(report.diagnostics.some((d: { scope: string }) => d.scope === 'events'));
  });

  it('is deterministic: converting twice gives byte-identical text files', async () => {
    const a = await convert(buildPsychMod());
    const b = await convert(buildPsychMod());
    const text = (r: typeof a.result) => r.files.filter((f) => f.type === 'text').map((f) => [f.path, f.type === 'text' ? f.content : '']);
    assert.deepEqual(text(a.result), text(b.result));
  });

  it('lists what could not be converted', async () => {
    const { result } = await convert(buildPsychMod());
    assert.ok(diagnostics(result, 'info', 'assets').some((d) => /shaders, videos/.test(d.message)));
  });

  describe('settings', () => {
    it('namespaces every converted asset under the (slugified) mod id', async () => {
      const { result } = await convert(buildPsychMod(), (s) => {
        s.mod.modId = 'My Cool Mod!';
      });
      const paths = outPaths(result);
      assert.ok(paths.includes('shared/images/my-cool-mod/characters/custom-dad.png'));
      assert.ok(paths.includes('data/levels/my-cool-mod.json'));
      assert.ok(paths.some((p) => p.startsWith('scripts/my-cool-mod/')));
      assert.ok(!paths.some((p) => p.includes('test-mod')));
      assert.equal(jsonOf(result, 'data/characters/custom-dad.json').assetPath, 'my-cool-mod/characters/custom-dad');
    });

    it('can skip images that no JSON refers to', async () => {
      const { result } = await convert(buildPsychMod(), (s) => {
        s.mod.includeUnusedImages = false;
      });
      assert.ok(!outPaths(result).includes('images/test-mod/custom-stage/bg.png'));
    });

    it('can skip the Lua conversion (the alt-animation module is not Lua and stays)', async () => {
      const { result } = await convert(buildPsychMod(), (s) => {
        s.mod.transpileLua = false;
      });
      assert.deepEqual(outPaths(result).filter((p) => p.endsWith('.hxc')), ['scripts/test-mod/PsychTestModAltAnimations.hxc']);
      assert.ok(diagnostics(result, 'info', 'lua').some((d) => /switched off/.test(d.message)));
    });

    it('can keep Psych weeks as separate levels (and show them in Story Mode)', async () => {
      const { result } = await convert(buildPsychMod(), (s) => {
        s.mod.preserveWeeks = true;
        s.mod.showInStoryMenu = true;
      });
      const paths = outPaths(result);
      assert.ok(paths.includes('data/levels/custom-week.json'));
      assert.ok(!paths.includes('data/levels/test-mod.json'), 'every song belongs to the week already');
      assert.ok(paths.includes('images/storymenu/titles/custom-week.png'));
      assert.deepEqual(jsonOf(result, 'data/levels/custom-week.json'), {
        version: '1.0.0',
        name: 'Tutorial Week',
        titleAsset: 'storymenu/titles/custom-week',
        background: '#AF66CE',
        songs: ['cool-song'],
        visible: true,
        props: [],
      });
    });

    it('keeps a level hidden from Story Mode when there is no week image', async () => {
      const files = withoutFiles(buildPsychMod(), /storymenu/);
      const { result } = await convert(files, (s) => {
        s.mod.showInStoryMenu = true;
      });
      assert.equal(jsonOf(result, 'data/levels/test-mod.json').visible, false);
      assert.ok(diagnostics(result, 'warning', 'level').length >= 1);
    });

    it('keeps song ids unique when two songs are given the same id', async () => {
      const second = coolSongChart({ song: 'Second Song' });
      const files = [
        ...buildPsychMod(),
        memoryFile('TestMod/data/second-song/second-song.json', JSON.stringify(second)),
        memoryFile('TestMod/songs/second-song/Inst.ogg', fakeOgg()),
      ];
      const { result } = await convert(files, (s) => {
        s.songs['second-song'].id = 'cool-song';
      });
      const paths = outPaths(result);
      assert.ok(paths.includes('data/songs/cool-song/cool-song-chart.json'));
      assert.ok(paths.includes('data/songs/cool-song-2/cool-song-2-chart.json'));
      assert.deepEqual(jsonOf(result, 'data/levels/test-mod.json').songs, ['cool-song', 'cool-song-2']);
    });

    it('skips songs without any enabled difficulty', async () => {
      const { result } = await convert(buildPsychMod(), (s) => {
        s.songs['cool-song'].difficulties = [];
      });
      assert.equal(result.stats.songs, 0);
      assert.ok(!outPaths(result).some((p) => p.startsWith('data/songs/') || p.startsWith('data/levels/')));
    });
  });

  describe('audio', () => {
    it('renames split vocals to the character ids and keeps a single Voices.ogg', async () => {
      const split = [
        ...withoutFiles(buildPsychMod(), /Voices\.ogg$/),
        memoryFile('TestMod/songs/cool-song/Voices-Player.ogg', fakeOgg(5)),
        memoryFile('TestMod/songs/cool-song/Voices-Opponent.ogg', fakeOgg(6)),
      ];
      const { result } = await convert(split);
      const paths = outPaths(result);
      assert.ok(paths.includes('songs/cool-song/Voices-bf.ogg'));
      assert.ok(paths.includes('songs/cool-song/Voices-custom-dad.ogg'));
      assert.ok(!paths.includes('songs/cool-song/Voices.ogg'));
    });

    it('does not complain about missing vocals when the chart says there are none', async () => {
      const chart = coolSongChart({ needsVoices: false });
      const files = [memoryFile('M/data/cool-song/cool-song.json', JSON.stringify(chart)), memoryFile('M/songs/cool-song/Inst.ogg', fakeOgg())];
      const { result } = await convert(files);
      assert.ok(!diagnostics(result, undefined, 'audio').some((d) => /Voices/.test(d.message)));
    });

    it('warns about non-ogg instrumentals', async () => {
      const chart = coolSongChart();
      const files = [memoryFile('M/data/cool-song/cool-song.json', JSON.stringify(chart)), memoryFile('M/songs/cool-song/Inst.mp3', fakeOgg())];
      const { result } = await convert(files);
      assert.ok(diagnostics(result, 'warning', 'audio').some((d) => /OGG Vorbis/.test(d.message)));
    });
  });

  describe('upload shapes', () => {
    it('finds the mod root inside a wrapper folder and names the mod after it', async () => {
      const { analysis } = await convert(buildPsychMod({ folder: 'Downloads/Some Mod Folder' }));
      assert.equal(analysis.root, 'Downloads/Some Mod Folder');
      assert.equal(analysis.rootName, 'Some Mod Folder');
      assert.equal(analysis.rootCandidates.length, 1, 'images/characters must not count as a second mod root');
    });

    it('also handles the contents of a mod folder without a wrapper', async () => {
      const { analysis, result } = await convert(buildPsychMod({ folder: '' }));
      assert.equal(analysis.root, '');
      assert.equal(analysis.rootName, 'dropped');
      assert.ok(outPaths(result).includes('data/songs/cool-song/cool-song-chart.json'));
    });

    it('converts individually dropped files (no folders): chart, character, stage and the audio next to them', async () => {
      const mod = buildPsychMod();
      const bytes = async (path: string) => (await mod.find((f) => f.path === `TestMod/${path}`)!.bytes()) as Uint8Array;
      const text = async (path: string) => mod.find((f) => f.path === `TestMod/${path}`)!.text();
      const files = [
        memoryFile('cool-song.json', await text('data/cool-song/cool-song.json')),
        memoryFile('custom-dad.json', await text('characters/custom-dad.json')),
        memoryFile('custom-stage.json', await text('stages/custom-stage.json')),
        memoryFile('Inst.ogg', await bytes('songs/cool-song/Inst.ogg')),
        memoryFile('custom-dad.png', await bytes('images/characters/custom-dad.png')),
      ];
      const { result } = await convert(files);
      assert.equal(result.stats.songs, 1);
      assert.equal(result.stats.stages, 1);
      assert.ok(outPaths(result).includes('data/characters/custom-dad.json'));
      assert.ok(outPaths(result).includes('songs/cool-song/Inst.ogg'), 'a lone Inst.ogg belongs to the only song');
    });

    it('ignores JSON files it does not recognise (for example V-Slice files) with a note', async () => {
      const vslice = JSON.stringify({ version: '1.0.0', name: 'Custom Dad', renderType: 'sparrow', animations: [] });
      const loose = [memoryFile('custom-dad.json', vslice), memoryFile('cool-song.json', JSON.stringify(coolSongChart())), memoryFile('Inst.ogg', fakeOgg())];
      const { result } = await convert(loose);
      assert.equal(result.stats.songs, 1);
      assert.ok(diagnostics(result, 'info', 'json').some((d) => /not recognised/.test(d.message)));
    });

    it('tells the user when there is nothing to convert', async () => {
      const { result } = await convert([memoryFile('readme.txt', 'hello'), memoryFile('pic.png', PNG_1X1)]);
      assert.equal(result.stats.songs, 0);
      assert.ok(diagnostics(result, 'warning', 'chart').some((d) => /No Psych charts were found/.test(d.message)));
    });

    it('still converts the characters of a mod without songs (scripts may switch to them)', async () => {
      const files = buildPsychMod().filter((f) => !/data\/|songs\/|weeks\/|stages\//.test(f.path));
      const { result } = await convert(files);
      assert.equal(result.stats.songs, 0);
      assert.equal(result.stats.characters, 1);
      assert.ok(outPaths(result).includes('data/characters/custom-dad.json'));
      assert.ok(!outPaths(result).some((p) => p.startsWith('data/levels/')));
    });

    it('applies edits to the pack.json-derived defaults', async () => {
      const files = withFile(buildPsychMod(), 'TestMod/pack.json', JSON.stringify({ name: 'Fancy Pack', description: 'Fancy', restart: false }));
      const { result, settings } = await convert(files);
      assert.equal(settings.mod.modId, 'fancy-pack');
      assert.equal(jsonOf(result, '_polymod_meta.json').title, 'Fancy Pack');
      assert.ok(outPaths(result).includes('data/levels/fancy-pack.json'));
    });
  });
});
