import { useId, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Analysis, ConversionResult, ConvertSettings, SongSettings } from '../types/project';
import { sortDifficulties } from '../utils/difficulty';
import { formatTime } from '../utils/format';
import { slugify } from '../utils/ids';
import { readChartNotes, readReport, textFile } from '../utils/resultView';
import { clamp } from '../utils/timing';
import { ChartStrip } from './ChartStrip';
import { NumberField, Panel, SelectField, TextField } from './fields';

const NOTE_STYLES = [
  { value: 'funkin', label: 'Funkin (default)' },
  { value: 'pixel', label: 'Pixel' },
];

interface SongInspectorProps {
  analysis: Analysis;
  settings: ConvertSettings;
  result: ConversionResult | null;
  onPatch(key: string, patch: Partial<SongSettings>): void;
  onReset(key: string): void;
}

export function SongInspector({ analysis, settings, result, onPatch, onReset }: SongInspectorProps) {
  const [selected, setSelected] = useState('');
  const [stripChoice, setStripChoice] = useState('');
  const ratingsId = useId();

  const song = analysis.songs.find((s) => s.key === selected) ?? analysis.songs[0];
  const cfg = song ? settings.songs[song.key] : undefined;

  // The chart strip reads the converted chart, so it shows exactly what V-Slice will load.
  const report = useMemo(() => readReport(result), [result]);
  const songId = song ? report.songs.find((s) => s.key === song.key)?.id : undefined;
  const chartText = songId ? textFile(result, `data/songs/${songId}/${songId}-chart.json`)?.content : undefined;
  const stripDifficulty = cfg && cfg.difficulties.includes(stripChoice) ? stripChoice : (cfg?.difficulties[0] ?? '');
  const notes = useMemo(() => readChartNotes(chartText, stripDifficulty), [chartText, stripDifficulty]);

  if (!song || !cfg) {
    return (
      <Panel title="Freeplay and song settings">
        <p className="text-[13px] leading-relaxed text-fg-muted">
          No songs were found. Psych Engine keeps a chart at <span className="font-mono">data/&lt;song&gt;/&lt;song&gt;.json</span>, so add one
          and drop the mod again. Characters and stages are still converted.
        </p>
      </Panel>
    );
  }

  const key = song.key;
  const available = sortDifficulties(song.charts.map((c) => c.difficulty));
  const idSlug = slugify(cfg.id, key);
  const previewError = cfg.previewEnd <= cfg.previewStart ? 'The preview has to end after it starts.' : null;

  const setDifficulty = (difficulty: string, on: boolean) => {
    const next = on ? sortDifficulties([...new Set([...cfg.difficulties, difficulty])]) : cfg.difficulties.filter((d) => d !== difficulty);
    if (next.length > 0) onPatch(key, { difficulties: next });
  };
  const setRating = (difficulty: string, value: number) =>
    onPatch(key, { ratings: { ...cfg.ratings, [difficulty]: clamp(Math.round(value), 1, 10) } });

  const noteStyles = NOTE_STYLES.some((s) => s.value === cfg.noteStyle) ? NOTE_STYLES : [...NOTE_STYLES, { value: cfg.noteStyle, label: cfg.noteStyle }];

  return (
    <Panel
      title="Freeplay and song settings"
      description="How each song shows up in the Freeplay menu."
      action={
        <button type="button" className="btn btn-quiet" onClick={() => onReset(key)}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset song
        </button>
      }
    >
      {analysis.songs.length > 1 ? (
        <SelectField
          label="Song"
          className="mb-4"
          value={key}
          options={analysis.songs.map((s) => ({ value: s.key, label: s.name || s.key }))}
          onChange={setSelected}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Song title" value={cfg.songName} onChange={(songName) => onPatch(key, { songName })} />
        <TextField label="Artist" value={cfg.artist} onChange={(artist) => onPatch(key, { artist })} hint="Shown under the title in Freeplay." />
        <TextField label="Charter" value={cfg.charter} onChange={(charter) => onPatch(key, { charter })} hint="Optional." />
        <TextField
          label="Song id"
          code
          value={cfg.id}
          onChange={(id) => onPatch(key, { id })}
          error={cfg.id.trim() === '' ? 'A song id is required.' : null}
          hint={
            idSlug !== cfg.id ? (
              <>
                Saved as <span className="font-mono">{idSlug}</span>
              </>
            ) : (
              <>
                Names <span className="font-mono">data/songs/{idSlug}/</span> and <span className="font-mono">songs/{idSlug}/</span>.
              </>
            )
          }
        />
        <TextField
          label="Album id"
          code
          list="album-options"
          value={cfg.album}
          onChange={(album) => onPatch(key, { album })}
          hint="The album cover Freeplay shows while this song is selected. Empty leaves it out."
        />
        <SelectField label="Note style" value={cfg.noteStyle} options={noteStyles} onChange={(noteStyle) => onPatch(key, { noteStyle })} />
      </div>

      <datalist id="album-options">
        <option value="volume1" />
      </datalist>

      <div role="group" aria-labelledby={ratingsId} className="mt-5 min-w-0 border-t border-line pt-4">
        <h3 id={ratingsId} className="text-[13px] font-medium text-fg">
          Difficulties and ratings
        </h3>
        <p className="hint mb-3">Ratings from 1 to 10 fill the difficulty meter in Freeplay.</p>
        <ul className="space-y-2.5">
          {available.map((difficulty) => {
            const on = cfg.difficulties.includes(difficulty);
            const rating = cfg.ratings[difficulty] ?? 3;
            return (
              <li key={difficulty} className="grid grid-cols-[auto_5rem_minmax(0,1fr)_1.5rem] items-center gap-3">
                <input
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-accent-strong disabled:cursor-not-allowed"
                  checked={on}
                  disabled={on && cfg.difficulties.length === 1}
                  aria-label={`Include ${difficulty}`}
                  onChange={(e) => setDifficulty(difficulty, e.target.checked)}
                />
                <span className={`truncate text-[13px] capitalize ${on ? 'text-fg' : 'text-fg-subtle'}`}>{difficulty}</span>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={rating}
                  disabled={!on}
                  aria-label={`Rating of ${difficulty}`}
                  className="h-1 w-full cursor-pointer accent-accent-strong disabled:cursor-not-allowed disabled:opacity-40"
                  onChange={(e) => setRating(difficulty, Number(e.target.value))}
                />
                <span className={`text-right text-[13px] tabular-nums ${on ? 'text-fg-muted' : 'text-fg-subtle'}`}>{rating}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <NumberField
          label="Preview start (ms)"
          min={0}
          step={100}
          value={cfg.previewStart}
          hint={formatTime(cfg.previewStart)}
          onChange={(n) => onPatch(key, { previewStart: Math.max(0, Math.round(n)) })}
        />
        <NumberField
          label="Preview end (ms)"
          min={0}
          step={100}
          value={cfg.previewEnd}
          error={previewError}
          hint={formatTime(cfg.previewEnd)}
          onChange={(n) => onPatch(key, { previewEnd: Math.max(0, Math.round(n)) })}
        />
        <p className="hint -mt-2 sm:col-span-2">Freeplay plays this part of the instrumental while the song is selected.</p>
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-medium text-fg">Chart preview</h3>
          {cfg.difficulties.length > 1 ? (
            <div role="group" aria-label="Difficulty shown in the chart preview" className="flex gap-1">
              {cfg.difficulties.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === stripDifficulty}
                  className={`rounded-md border px-2 py-0.5 text-xs capitalize transition-colors ${
                    d === stripDifficulty ? 'border-accent bg-accent-soft text-fg' : 'border-line text-fg-muted hover:text-fg'
                  }`}
                  onClick={() => setStripChoice(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <ChartStrip notes={notes} previewStart={cfg.previewStart} previewEnd={cfg.previewEnd} />
      </div>
    </Panel>
  );
}
