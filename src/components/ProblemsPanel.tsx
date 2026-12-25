import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, Info } from 'lucide-react';
import type { Diagnostic, Severity } from '../types/project';
import { plural } from '../utils/format';
import { countSeverities, scopeLabel, sortDiagnostics } from '../utils/resultView';

const LIMIT = 200;

const LABELS: Record<Severity, string> = { error: 'Errors', warning: 'Warnings', info: 'Notes' };
const WORDS: Record<Severity, string> = { error: 'Error', warning: 'Warning', info: 'Note' };

function SeverityIcon({ severity, className = 'h-4 w-4' }: { severity: Severity; className?: string }) {
  if (severity === 'error') return <AlertCircle className={`${className} text-danger`} aria-hidden="true" />;
  if (severity === 'warning') return <AlertTriangle className={`${className} text-warn`} aria-hidden="true" />;
  return <Info className={`${className} text-info`} aria-hidden="true" />;
}

interface ProblemsPanelProps {
  diagnostics: Diagnostic[];
  onOpenFile(path: string): void;
}

/** Everything the converter noticed: input that could not be read, features V-Slice lacks, and its own self-check. */
export function ProblemsPanel({ diagnostics, onOpenFile }: ProblemsPanelProps) {
  const [shownSeverities, setShownSeverities] = useState<Record<Severity, boolean>>({ error: true, warning: true, info: true });
  const [showAll, setShowAll] = useState(false);

  const counts = useMemo(() => countSeverities(diagnostics), [diagnostics]);
  const visible = useMemo(() => sortDiagnostics(diagnostics).filter((d) => shownSeverities[d.severity]), [diagnostics, shownSeverities]);
  const list = showAll ? visible : visible.slice(0, LIMIT);

  return (
    <section className="panel flex h-full min-h-[28rem] flex-col overflow-hidden" aria-label="Problems">
      <div className="panel-head flex-wrap">
        <h2 className="panel-title mr-2">Problems</h2>
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
          {(['error', 'warning', 'info'] as const).map((severity) => (
            <button
              key={severity}
              type="button"
              aria-pressed={shownSeverities[severity]}
              onClick={() => setShownSeverities((s) => ({ ...s, [severity]: !s[severity] }))}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors ${
                shownSeverities[severity] ? 'border-line bg-canvas-overlay text-fg' : 'border-transparent text-fg-subtle hover:text-fg-muted'
              }`}
            >
              <SeverityIcon severity={severity} className="h-3.5 w-3.5" />
              {LABELS[severity]}
              <span className="tabular-nums text-fg-muted">{counts[severity]}</span>
            </button>
          ))}
        </div>
      </div>

      {diagnostics.length === 0 ? (
        <div className="grid flex-1 place-items-center p-8 text-center">
          <div>
            <Check className="mx-auto h-5 w-5 text-ok" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-fg">No problems found</p>
            <p className="mt-1 text-xs text-fg-muted">The converted files passed the converter&apos;s own checks.</p>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <p className="p-6 text-center text-[13px] text-fg-muted">Nothing matches the selected filters.</p>
      ) : (
        <ol className="min-h-0 flex-1 divide-y divide-line-muted overflow-y-auto">
          {list.map((d, i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-3">
              <span className="mt-0.5 shrink-0">
                <SeverityIcon severity={d.severity} />
                <span className="sr-only">{WORDS[d.severity]}: </span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-[13px] leading-relaxed text-fg">{d.message}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-subtle">
                  <span>{scopeLabel(d.scope)}</span>
                  {d.file ? <span className="break-all font-mono">{d.file}</span> : null}
                </p>
              </div>
              {d.output ? (
                <button type="button" className="btn btn-quiet h-7 px-2 text-xs" onClick={() => onOpenFile(d.output as string)}>
                  Open file
                </button>
              ) : null}
            </li>
          ))}
          {!showAll && visible.length > LIMIT ? (
            <li className="px-4 py-3">
              <button type="button" className="text-[13px] text-info hover:underline" onClick={() => setShowAll(true)}>
                Show all {plural(visible.length, 'problem')}
              </button>
            </li>
          ) : null}
        </ol>
      )}
    </section>
  );
}
