import { Check, Download, Loader2 } from 'lucide-react';
import type { ExportSummary } from '../hooks/useConverter';
import { formatBytes, plural } from '../utils/format';

interface ExportBarProps {
  fileCount: number;
  errors: number;
  warnings: number;
  modId: string;
  wrap: boolean;
  onWrap(wrap: boolean): void;
  exporting: { percent: number; label: string } | null;
  last: ExportSummary | null;
  disabled: boolean;
  onDownload(): void;
  onShowProblems(): void;
}

export function ExportBar({
  fileCount,
  errors,
  warnings,
  modId,
  wrap,
  onWrap,
  exporting,
  last,
  disabled,
  onDownload,
  onShowProblems,
}: ExportBarProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas/95 backdrop-blur">
      {exporting ? (
        <div
          role="progressbar"
          aria-label="Building the zip"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={exporting.percent}
          className="absolute inset-x-0 top-0 h-0.5 bg-line-muted"
        >
          <div className="h-full bg-accent transition-[width] duration-150" style={{ width: `${exporting.percent}%` }} />
        </div>
      ) : null}

      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <div className="order-1 flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-[13px] font-medium text-fg">{plural(fileCount, 'file')} ready</p>
          {errors > 0 ? (
            <button
              type="button"
              onClick={onShowProblems}
              className="inline-flex h-6 items-center rounded-full border border-danger/40 bg-danger/10 px-2 text-xs text-danger hover:bg-danger/20"
            >
              {plural(errors, 'error')}
            </button>
          ) : null}
          {warnings > 0 ? (
            <button
              type="button"
              onClick={onShowProblems}
              className="inline-flex h-6 items-center rounded-full border border-warn/40 bg-warn/10 px-2 text-xs text-warn hover:bg-warn/20"
            >
              {plural(warnings, 'warning')}
            </button>
          ) : null}
          {errors === 0 && warnings === 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-ok">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              No problems found
            </span>
          ) : null}
        </div>

        {/* On a phone the button sits beside the summary and the checkbox gets a row of its own. */}
        <label className="order-3 flex w-full cursor-pointer items-center gap-2 text-[13px] text-fg-muted sm:order-2 sm:ml-auto sm:w-auto">
          <input type="checkbox" className="h-4 w-4 accent-accent-strong" checked={wrap} onChange={(e) => onWrap(e.target.checked)} />
          <span>
            Put the files in a <span className="font-mono text-fg">{modId}/</span> folder
          </span>
        </label>

        <button
          type="button"
          className="btn btn-primary order-2 ml-auto h-9 px-4 sm:order-3 sm:ml-0"
          disabled={disabled || exporting !== null}
          onClick={onDownload}
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
          {exporting ? `Building zip, ${exporting.percent}%` : 'Download .zip'}
        </button>
      </div>

      {last ? (
        <div role="status" className="border-t border-line-muted">
          <div className="mx-auto max-w-[1400px] space-y-1 px-4 py-2 text-xs text-fg-muted">
            <p>
              Saved <span className="font-mono text-fg">{last.fileName}</span> ({formatBytes(last.size)}, {plural(last.fileCount, 'file')}).{' '}
              {last.wrapped ? (
                <>
                  Extract it into the game&apos;s <span className="font-mono">mods/</span> folder, so that{' '}
                  <span className="font-mono">mods/{last.modId}/_polymod_meta.json</span> exists.
                </>
              ) : (
                <>
                  Create <span className="font-mono">mods/{last.modId}/</span> and extract the zip into it.
                </>
              )}
            </p>
            {last.skipped.length > 0 ? (
              <p className="text-warn">
                {plural(last.skipped.length, 'file')} could not be generated and {last.skipped.length === 1 ? 'was' : 'were'} left out:{' '}
                <span className="font-mono">{last.skipped.slice(0, 3).join(', ')}</span>
                {last.skipped.length > 3 ? ` and ${last.skipped.length - 3} more` : ''}.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
