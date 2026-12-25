import { useMemo } from 'react';
import { AlertTriangle, Check, Package } from 'lucide-react';
import type { Analysis } from '../types/project';
import { plural } from '../utils/format';
import { LoadingBar } from './LoadingBar';
import { Field } from './fields';

/** The folders that tell a Psych Engine mod apart; the others are optional extras. */
const DETECTED = ['data', 'characters', 'stages', 'songs', 'images', 'scripts', 'weeks', 'sounds', 'music'];

interface ProjectSummaryProps {
  analysis: Analysis;
  notes: string[];
  /** Label of a re-analysis that is running (after picking another mod folder), or ''. */
  loading: string;
  onSelectRoot(root: string): void;
}

export function ProjectSummary({ analysis, notes, loading, onSelectRoot }: ProjectSummaryProps) {
  const found = useMemo(() => new Set(analysis.fs.listSubdirs('').map((d) => d.toLowerCase())), [analysis]);
  const charts = analysis.songs.reduce((sum, s) => sum + s.charts.length, 0);

  const counts: [string, number][] = [
    ['Songs', analysis.songs.length],
    ['Charts', charts],
    ['Characters', analysis.characters.length],
    ['Stages', analysis.stages.length],
    ['Weeks', analysis.weeks.length],
    ['Scripts', analysis.scripts.length],
  ];

  return (
    <section className="panel" aria-label="Detected mod">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-line bg-canvas-inset text-accent">
            <Package className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold">{analysis.rootName}</h1>
            <p className="text-xs text-fg-muted">Psych Engine mod with {plural(analysis.fs.size, 'file')}</p>
          </div>
        </div>
        <dl className="grid grow grid-cols-3 gap-x-6 gap-y-3 sm:grid-cols-6 lg:ml-auto lg:max-w-xl">
          {counts.map(([label, n]) => (
            <div key={label}>
              <dt className="text-xs text-fg-muted">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums leading-tight">{n}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="border-t border-line px-4 py-3">
        <p className="mb-2 text-xs text-fg-muted">Psych folders detected</p>
        <ul className="flex flex-wrap gap-1.5">
          {DETECTED.map((name) => {
            const has = found.has(name);
            return (
              <li
                key={name}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs ${
                  has ? 'border-ok/40 bg-ok/10 text-ok' : 'border-line text-fg-subtle'
                }`}
              >
                {has ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                {name}/<span className="sr-only">{has ? ' found' : ' not found'}</span>
              </li>
            );
          })}
        </ul>
        {analysis.unsupportedFolders.length > 0 ? (
          <p className="mt-3 flex items-start gap-2 text-xs text-warn">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Not converted: <span className="font-mono">{analysis.unsupportedFolders.map((f) => `${f}/`).join(', ')}</span>. V-Slice has no
              equivalent, so these stay behind.
            </span>
          </p>
        ) : null}
      </div>

      {analysis.rootCandidates.length > 1 ? (
        <div className="border-t border-line px-4 py-3">
          <Field
            label="Mod folder inside this upload"
            hint="More than one folder looks like a Psych Engine mod. Pick the one to convert."
            className="max-w-md"
          >
            {({ id, describedBy }) => (
              <select id={id} className="input pr-8" value={analysis.root} aria-describedby={describedBy} onChange={(e) => onSelectRoot(e.target.value)}>
                {analysis.rootCandidates.map((c) => (
                  <option key={c.root} value={c.root}>
                    {`${c.root || 'Top level'} (${plural(c.score, 'known folder')})`}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      ) : null}

      {notes.length > 0 ? (
        <ul className="space-y-1 border-t border-line px-4 py-3 text-xs text-fg-muted">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      {loading ? (
        <div className="border-t border-line px-4 py-3">
          <LoadingBar label={loading} />
        </div>
      ) : null}
    </section>
  );
}
