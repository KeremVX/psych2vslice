import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Diagnostic, OutputFile } from '../src/types/project';
import { blockCommentStarts, tokenizeLine } from '../src/utils/highlight';
import { formatBytes, formatTime, plural } from '../src/utils/format';
import {
  countSeverities,
  defaultTabs,
  groupFiles,
  labelPaths,
  readChartNotes,
  readReport,
  remapTabs,
  scopeLabel,
  sortDiagnostics,
  textFile,
} from '../src/utils/resultView';
import { apiVersionProblem, isVersion, olderThan } from '../src/utils/version';
import { buildPsychMod } from './fixtures';
import { convert } from './helpers';

const text = (path: string, group: OutputFile['group'], content = '{}'): OutputFile => ({ path, type: 'text', group, language: 'json', content });

describe('version helpers', () => {
  it('accepts supported api versions and explains the rest', () => {
    assert.equal(apiVersionProblem('0.8.0'), null);
    assert.equal(apiVersionProblem(' 0.6.3 '), null);
    assert.match(apiVersionProblem('0.6.2') ?? '', /older than 0\.6\.3/);
    assert.match(apiVersionProblem('0.8') ?? '', /three numbers/);
    assert.match(apiVersionProblem('') ?? '', /three numbers/);
  });

  it('compares major, minor and patch in order', () => {
    assert.equal(isVersion('1.10.0'), true);
    assert.equal(isVersion('v1.0.0'), false);
    assert.equal(olderThan('0.5.0'), true);
    assert.equal(olderThan('0.6.3'), false);
    assert.equal(olderThan('0.10.0'), false);
    assert.equal(olderThan('1.0.0', '2.0.0'), true);
  });
});

describe('formatting', () => {
  it('formats sizes, times and counts', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
    assert.equal(formatTime(83500), '1:24');
    assert.equal(formatTime(-5), '0:00');
    assert.equal(plural(1, 'song'), '1 song');
    assert.equal(plural(2, 'song'), '2 songs');
    assert.equal(plural(1234, 'note'), '1,234 notes');
  });
});

describe('syntax highlighting', () => {
  const classes = (line: string) => tokenizeLine(line, 'json').tokens.filter((t) => t.cls).map((t) => `${t.cls}:${t.text}`);

  it('tells JSON keys from string values', () => {
    assert.deepEqual(classes('  "songName": "Test",'), ['tok-key:"songName"', 'tok-punct::', 'tok-str:"Test"', 'tok-punct:,']);
    assert.deepEqual(classes('{ "a": [1, -2.5e3, true, null] }'), [
      'tok-punct:{',
      'tok-key:"a"',
      'tok-punct::',
      'tok-punct:[',
      'tok-num:1',
      'tok-punct:,',
      'tok-num:-2.5e3',
      'tok-punct:,',
      'tok-lit:true',
      'tok-punct:,',
      'tok-lit:null',
      'tok-punct:]',
      'tok-punct:}',
    ]);
  });

  it('keeps the original text intact', () => {
    for (const line of ['  "a": "x \\" y",', 'plain text', '', '{"k":[]}']) {
      assert.equal(tokenizeLine(line, 'json').tokens.map((t) => t.text).join(''), line);
    }
  });

  it('highlights Haxe and follows block comments across lines', () => {
    const lines = ['/* start', 'still comment', 'end */ var x = 1; // tail', 'function create() { return Math.max(1, 2); }'];
    const starts = blockCommentStarts(lines, 'hxc');
    assert.deepEqual(starts, [false, true, true, false]);
    assert.deepEqual(tokenizeLine(lines[1], 'hxc', starts[1]).tokens, [{ text: 'still comment', cls: 'tok-com' }]);
    const third = tokenizeLine(lines[2], 'hxc', starts[2]).tokens.filter((t) => t.cls).map((t) => `${t.cls}:${t.text}`);
    assert.deepEqual(third, ['tok-com:end */', 'tok-kw:var', 'tok-num:1', 'tok-com:// tail']);
    const fourth = tokenizeLine(lines[3], 'hxc', false).tokens.filter((t) => t.cls).map((t) => `${t.cls}:${t.text}`);
    assert.ok(fourth.includes('tok-kw:function'));
    assert.ok(fourth.includes('tok-fn:create'));
    assert.ok(fourth.includes('tok-type:Math'));
    assert.ok(fourth.includes('tok-kw:return'));
  });

  it('does not tokenise plain text or absurdly long lines', () => {
    assert.deepEqual(tokenizeLine('"a": 1', 'text').tokens, [{ text: '"a": 1', cls: '' }]);
    const long = `{"k":"${'x'.repeat(5000)}"}`;
    assert.deepEqual(tokenizeLine(long, 'json').tokens, [{ text: long, cls: '' }]);
  });
});

describe('preview tabs', () => {
  const before = [
    text('_polymod_meta.json', 'polymod'),
    text('data/levels/mod.json', 'level'),
    text('data/songs/x/x-metadata.json', 'metadata'),
    text('data/songs/x/x-chart.json', 'chart'),
  ];

  it('follows files that a setting renamed', () => {
    const after = [
      text('_polymod_meta.json', 'polymod'),
      text('data/levels/mod.json', 'level'),
      text('data/songs/y/y-metadata.json', 'metadata'),
      text('data/songs/y/y-chart.json', 'chart'),
    ];
    assert.deepEqual(remapTabs(['data/songs/x/x-chart.json', 'data/levels/mod.json', 'data/songs/x/x-metadata.json'], before, after), [
      'data/songs/y/y-chart.json',
      'data/levels/mod.json',
      'data/songs/y/y-metadata.json',
    ]);
  });

  it('drops tabs whose file is simply gone, and never jumps to a file that already existed', () => {
    const two = [text('data/songs/a/a-chart.json', 'chart'), text('data/songs/b/b-chart.json', 'chart')];
    const oneLeft = [text('data/songs/b/b-chart.json', 'chart')];
    assert.deepEqual(remapTabs(['data/songs/a/a-chart.json'], two, oneLeft), []);
    assert.deepEqual(remapTabs(['data/songs/a/a-chart.json'], two, []), []);
    assert.deepEqual(remapTabs(['nope.json'], two, two), []);
  });

  it('opens the level, a song and the mod meta first', () => {
    assert.deepEqual(defaultTabs(before), ['data/levels/mod.json', 'data/songs/x/x-metadata.json', 'data/songs/x/x-chart.json', '_polymod_meta.json']);
    assert.deepEqual(defaultTabs([]), []);
  });

  it('groups files in order of appearance and labels clashing names with their path', () => {
    const groups = groupFiles(before);
    assert.deepEqual(
      groups.map((g) => [g.group, g.files.length]),
      [['polymod', 1], ['level', 1], ['metadata', 1], ['chart', 1]],
    );
    const labels = labelPaths(['a/icon.png', 'b/icon.png', 'c/other.png']);
    assert.equal(labels.get('a/icon.png'), 'a/icon.png');
    assert.equal(labels.get('c/other.png'), 'other.png');
  });
});

describe('diagnostics helpers', () => {
  const list: Diagnostic[] = [
    { severity: 'info', scope: 'lua', message: 'i1' },
    { severity: 'error', scope: 'chart', message: 'e1' },
    { severity: 'warning', scope: 'chart', message: 'w1' },
    { severity: 'error', scope: 'validate', message: 'e2' },
    { severity: 'warning', scope: 'json', message: 'w2' },
  ];

  it('counts and sorts by severity without reshuffling equals', () => {
    assert.deepEqual(countSeverities(list), { error: 2, warning: 2, info: 1 });
    assert.deepEqual(sortDiagnostics(list).map((d) => d.message), ['e1', 'e2', 'w1', 'w2', 'i1']);
    assert.deepEqual(list.map((d) => d.message), ['i1', 'e1', 'w1', 'e2', 'w2'], 'the input is left alone');
  });

  it('names scopes for people', () => {
    assert.equal(scopeLabel('validate'), 'Validation');
    assert.equal(scopeLabel('lua'), 'Lua');
    assert.equal(scopeLabel('chart'), 'Chart');
  });
});

describe('reading a conversion result', () => {
  it('finds the converted chart of every song through report.json', async () => {
    const { result } = await convert(buildPsychMod());
    const report = readReport(result);
    assert.ok(report.songs.length >= 1);
    assert.ok(report.characters.length >= 1);
    const song = report.songs[0]!;
    const chart = textFile(result, `data/songs/${song.id}/${song.id}-chart.json`);
    assert.ok(chart, 'the chart file is listed in the report');
    const notes = readChartNotes(chart.content, 'normal').length + readChartNotes(chart.content, 'hard').length + readChartNotes(chart.content, 'easy').length;
    assert.ok(notes > 0, 'at least one difficulty has notes');
  });

  it('survives missing and broken input', () => {
    assert.deepEqual(readReport(null), { songs: [], characters: [] });
    assert.deepEqual(readChartNotes(undefined, 'hard'), []);
    assert.deepEqual(readChartNotes('{not json', 'hard'), []);
    assert.deepEqual(readChartNotes('{"notes":{"hard":5}}', 'hard'), []);
    assert.equal(textFile(null, 'x'), undefined);
  });
});
