import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { memoryFile } from '../src/io/vfs';
import { buildPsychMod, coolSongChart, fakeOgg, section } from './fixtures';
import { convert, diagnostics, jsonOf, outPaths, singleSongMod, withFile, withoutFiles } from './helpers';

const CHART = 'data/songs/cool-song/cool-song-chart.json';
const META = 'data/songs/cool-song/cool-song-metadata.json';

describe('chart conversion', () => {
  it('maps lanes through mustHitSection (0-3 = player, 4-7 = opponent)', async () => {
    const { result } = await convert(buildPsychMod());
    const chart = jsonOf(result, CHART);
    assert.deepEqual(chart.notes.normal, [
      { t: 0, d: 0, l: 0 }, // mustHit section, data 0 -> player
      { t: 500, d: 1, l: 0 },
      { t: 1000, d: 4, l: 0 }, // mustHit section, data 4 -> opponent lane 0
      { t: 1500, d: 6, l: 250, k: 'hurt-note' }, // sustain + legacy note type
      { t: 2000, d: 6, l: 0, k: 'alt-animation' }, // opponent section, data 2 -> opponent; altAnim section
      { t: 2500, d: 1, l: 0 }, // opponent section, data 5 -> player lane 1
      { t: 4000, d: 0, l: 0 },
      { t: 6000, d: 7, l: 0, k: 'alt-animation' }, // "Alt Animation" note type
    ]);
  });

  it('keeps every difficulty with its own notes and scroll speed', async () => {
    const { result } = await convert(buildPsychMod());
    const chart = jsonOf(result, CHART);
    assert.deepEqual(Object.keys(chart.notes), ['normal', 'hard']);
    assert.deepEqual(chart.scrollSpeed, { normal: 2.2, hard: 2.8 });
    assert.deepEqual(
      chart.notes.hard.map((n: { t: number; d: number }) => [n.t, n.d]),
      [[0, 0], [250, 1], [500, 2], [750, 3], [2000, 2]],
    );
    assert.deepEqual(jsonOf(result, META).playData.difficulties, ['normal', 'hard']);
  });

  it('writes a time change for every BPM change', async () => {
    const { result } = await convert(buildPsychMod());
    const meta = jsonOf(result, META);
    assert.equal(meta.version, '2.2.2');
    assert.equal(meta.timeFormat, 'ms');
    assert.deepEqual(
      meta.timeChanges.map((c: { t: number; bpm: number }) => ({ t: c.t, bpm: c.bpm })),
      [{ t: 0, bpm: 120 }, { t: 4000, bpm: 150 }],
    );
  });

  it('adds FocusCamera events when the camera target changes', async () => {
    const { result } = await convert(buildPsychMod());
    const chart = jsonOf(result, CHART);
    const focus = chart.events.filter((e: { e: string }) => e.e === 'FocusCamera');
    assert.deepEqual(
      focus.map((e: { t: number; v: { char: number } }) => [e.t, e.v.char]),
      [[0, 0], [0, -1], [2000, 1], [4000, 0], [5600, 1]],
    );
    assert.deepEqual(focus[1].v, { char: -1, x: 100, y: 200 }); // "Camera Follow Pos"
    const times = chart.events.map((e: { t: number }) => e.t);
    assert.deepEqual(times, [...times].sort((a: number, b: number) => a - b), 'events must be sorted by time');
  });

  it('converts Play Animation and Change Scroll Speed (seconds -> steps)', async () => {
    const { result } = await convert(buildPsychMod());
    const chart = jsonOf(result, CHART);
    const anim = chart.events.find((e: { e: string; t: number }) => e.e === 'PlayAnimation' && e.t === 3000);
    assert.deepEqual(anim, { t: 3000, e: 'PlayAnimation', v: { target: 'bf', anim: 'hey', force: true } });
    const speed = chart.events.find((e: { e: string }) => e.e === 'ScrollSpeed');
    // 2 s at 120 BPM = 4 beats = 16 steps
    assert.deepEqual(speed, { t: 3000, e: 'ScrollSpeed', v: { scroll: 1.5, duration: 16, ease: 'linear', absolute: false } });
  });

  it('uses an instant scroll change when the duration is 0', async () => {
    const chart = coolSongChart({ events: [[500, [['Change Scroll Speed', '2', '0']]]] });
    const { result } = await convert(singleSongMod(chart));
    const speed = jsonOf(result, CHART).events.find((e: { e: string }) => e.e === 'ScrollSpeed');
    assert.equal(speed.v.ease, 'INSTANT');
    assert.equal(speed.v.duration, 0);
  });

  it('maps the Hey! event to bf "hey" and gf "cheer"', async () => {
    const events = [
      [100, [['Hey!', '', '']]],
      [200, [['Hey!', 'gf', '']]],
      [300, [['Hey!', 'Boyfriend', '1']]],
    ];
    const { result } = await convert(singleSongMod(coolSongChart({ events })));
    const hey = jsonOf(result, CHART).events.filter((e: { e: string }) => e.e === 'PlayAnimation');
    assert.deepEqual(
      hey.map((e: { t: number; v: { target: string; anim: string } }) => [e.t, e.v.target, e.v.anim]),
      [[100, 'bf', 'hey'], [100, 'gf', 'cheer'], [200, 'gf', 'cheer'], [300, 'bf', 'hey']],
    );
  });

  it('reports events that have no V-Slice equivalent instead of dropping them silently', async () => {
    const { result } = await convert(buildPsychMod());
    const warning = diagnostics(result, 'warning', 'events');
    assert.equal(warning.length, 1);
    assert.match(warning[0].message, /Totally Custom Event x1/);
    const report = jsonOf(result, '_psych2vslice/report.json');
    assert.deepEqual(report.unconvertedEvents, [{ song: 'cool-song', t: 3500, name: 'Totally Custom Event', value1: 'a', value2: 'b' }]);
  });

  it('merges events.json with the events embedded in the chart', async () => {
    const { result } = await convert(buildPsychMod());
    const chart = jsonOf(result, CHART);
    const hey = chart.events.find((e: { t: number; e: string }) => e.t === 1000 && e.e === 'PlayAnimation');
    assert.ok(hey, 'the Hey! event from events.json at 1000 ms is missing');
  });

  it('understands the old section format (lengthInSteps, player3)', async () => {
    const old = {
      song: {
        song: 'Old Song',
        notes: [
          { sectionNotes: [[0, 0, 0], [300, 4, 0]], lengthInSteps: 16, mustHitSection: true, bpm: 100, changeBPM: false },
          { sectionNotes: [[2400, 1, 0]], lengthInSteps: 16, mustHitSection: false, bpm: 100, changeBPM: false },
        ],
        bpm: 100,
        needsVoices: false,
        speed: 1.8,
        player1: 'bf',
        player2: 'dad',
        player3: 'gf',
      },
    };
    const { result } = await convert(singleSongMod(old, 'Old', 'old-song'));
    const chart = jsonOf(result, 'data/songs/old-song/old-song-chart.json');
    assert.deepEqual(chart.notes.normal, [
      { t: 0, d: 0, l: 0 },
      { t: 300, d: 4, l: 0 },
      { t: 2400, d: 5, l: 0 }, // section 2 starts at 2400 ms (16 steps at 100 BPM)
    ]);
    assert.deepEqual(
      chart.events.map((e: { t: number; v: { char: number } }) => [e.t, e.v.char]),
      [[0, 0], [2400, 1]],
    );
    const meta = jsonOf(result, 'data/songs/old-song/old-song-metadata.json');
    assert.deepEqual(meta.playData.characters, { player: 'bf', girlfriend: 'gf', opponent: 'dad', instrumental: '', altInstrumentals: [] });
    assert.equal(meta.playData.stage, 'mainStage');
  });

  it('turns gfSection into a girlfriend camera target', async () => {
    const chart = coolSongChart({}, [
      section([[0, 0, 0]], { mustHitSection: false, gfSection: true }),
      section([[2000, 0, 0]], { mustHitSection: true }),
    ]);
    const { result } = await convert(singleSongMod(chart));
    const focus = jsonOf(result, CHART).events.filter((e: { e: string; v: { x?: number } }) => e.e === 'FocusCamera' && e.v.x === undefined);
    assert.deepEqual(
      focus.map((e: { t: number; v: { char: number } }) => [e.t, e.v.char]),
      [[0, 2], [2000, 0]],
    );
  });

  it('applies the song settings from the inspector', async () => {
    const { result } = await convert(buildPsychMod(), (s) => {
      const song = s.songs['cool-song'];
      song.songName = 'Renamed';
      song.artist = 'Somebody';
      song.charter = 'Me';
      song.album = 'my-album';
      song.ratings = { normal: 7, hard: 10 };
      song.previewStart = 1000;
      song.previewEnd = 4000;
      song.noteStyle = 'pixel';
    });
    const meta = jsonOf(result, META);
    assert.equal(meta.songName, 'Renamed');
    assert.equal(meta.artist, 'Somebody');
    assert.equal(meta.charter, 'Me');
    assert.deepEqual(meta.playData.ratings, { normal: 7, hard: 10 });
    assert.equal(meta.playData.album, 'my-album');
    assert.equal(meta.playData.previewStart, 1000);
    assert.equal(meta.playData.previewEnd, 4000);
    assert.equal(meta.playData.noteStyle, 'pixel');
  });

  it('drops difficulties that were switched off', async () => {
    const { result } = await convert(buildPsychMod(), (s) => {
      s.songs['cool-song'].difficulties = ['hard'];
    });
    assert.deepEqual(Object.keys(jsonOf(result, CHART).notes), ['hard']);
    assert.deepEqual(jsonOf(result, META).playData.difficulties, ['hard']);
  });

  describe('error reporting', () => {
    it('flags sections without mustHitSection as an error', async () => {
      const chart = coolSongChart({}, [
        { sectionNotes: [[0, 0, 0], [500, 5, 0]], sectionBeats: 4, bpm: 120, changeBPM: false },
        section([[2000, 1, 0]]),
      ]);
      const { result } = await convert(singleSongMod(chart));
      const errors = diagnostics(result, 'error', 'chart');
      assert.equal(errors.length, 1);
      assert.match(errors[0].message, /1 of 2 sections have no "mustHitSection"/);
      // Psych's behaviour is kept: a missing flag counts as false (opponent section).
      assert.deepEqual(jsonOf(result, CHART).notes.normal[0], { t: 0, d: 4, l: 0 });
    });

    it('flags a missing Inst.ogg as an error but still converts the chart', async () => {
      const { result } = await convert(withoutFiles(buildPsychMod(), /Inst\.ogg$/));
      const errors = diagnostics(result, 'error', 'audio');
      assert.equal(errors.length, 1);
      assert.match(errors[0].message, /Inst\.ogg/);
      assert.ok(outPaths(result).includes(CHART));
      assert.ok(!outPaths(result).includes('songs/cool-song/Inst.ogg'));
    });

    it('flags malformed JSON with the file name and keeps the other difficulties', async () => {
      const files = withFile(buildPsychMod(), 'TestMod/data/cool-song/cool-song.json', '{ "song": { "song": "Cool Song", "notes": [ ');
      const { result } = await convert(files);
      const errors = diagnostics(result, 'error', 'json');
      assert.equal(errors.length, 1);
      assert.match(errors[0].message, /data\/cool-song\/cool-song\.json" is not valid JSON/);
      assert.deepEqual(Object.keys(jsonOf(result, CHART).notes), ['hard']);
    });

    it('repairs trailing commas and stray bytes after the closing brace like Psych does', async () => {
      const text =
        '{"song":{"song":"Cool Song","notes":[{"sectionNotes":[[0,0,0],],"mustHitSection":true,"sectionBeats":4,"bpm":100,},],' +
        '"bpm":100,"speed":2,"player1":"bf","player2":"dad",},}\u0000\u0000';
      const { result } = await convert([memoryFile('Mod/data/cool-song/cool-song.json', text), memoryFile('Mod/songs/cool-song/Inst.ogg', fakeOgg())]);
      assert.equal(diagnostics(result, 'error').length, 0, 'trailing commas / NUL bytes must be tolerated');
      assert.equal(jsonOf(result, CHART).notes.normal.length, 1);
    });

    it('skips a song whose charts have no sections, and says so', async () => {
      const empty = { song: { song: 'Cool Song', notes: [], bpm: 100, speed: 2, player1: 'bf', player2: 'dad' } };
      const { result } = await convert(singleSongMod(empty));
      assert.ok(diagnostics(result, 'error', 'chart').some((d) => /no sections/.test(d.message)));
      assert.ok(diagnostics(result, 'error', 'chart').some((d) => /No song could be converted/.test(d.message)));
      assert.ok(!outPaths(result).some((p) => p.startsWith('data/levels/')), 'no level without songs');
      assert.equal(result.stats.songs, 0);
    });

    it('skips out-of-range notes and reports them', async () => {
      const chart = coolSongChart({}, [section([[0, 0, 0], [100, 9, 0], [200, -1, 0], [300, 1, 0]])]);
      const { result } = await convert(singleSongMod(chart));
      assert.equal(jsonOf(result, CHART).notes.normal.length, 2);
      assert.ok(diagnostics(result, 'warning', 'chart').some((d) => /2 malformed or non-4K notes/.test(d.message)));
    });
  });
});
