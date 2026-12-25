import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert } from './components/Alert';
import { CodePreviewer } from './components/CodePreviewer';
import { DropZone } from './components/DropZone';
import { ExportBar } from './components/ExportBar';
import { Header } from './components/Header';
import { LayoutGuide } from './components/LayoutGuide';
import { ModSettingsPanel } from './components/ModSettingsPanel';
import { ProblemsPanel } from './components/ProblemsPanel';
import { ProjectSummary } from './components/ProjectSummary';
import { SongInspector } from './components/SongInspector';
import { useConverter } from './hooks/useConverter';
import type { Diagnostic } from './types/project';
import { plural } from './utils/format';
import { slugify } from './utils/ids';
import { countSeverities } from './utils/resultView';

type RightTab = 'preview' | 'problems';

const NO_DIAGNOSTICS: Diagnostic[] = [];

interface TabButtonProps {
  id: string;
  panel: string;
  selected: boolean;
  onSelect(): void;
  children: ReactNode;
}

function TabButton({ id, panel, selected, onSelect, children }: TabButtonProps) {
  return (
    <button
      type="button"
      role="tab"
      id={id}
      aria-controls={panel}
      aria-selected={selected}
      onClick={onSelect}
      className={`-mb-px inline-flex items-center border-b-2 px-3 py-2 text-[13px] font-medium transition-colors ${
        selected ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg'
      }`}
    >
      {children}
    </button>
  );
}

export default function App() {
  const api = useConverter();
  const { analysis, settings, result } = api;
  const [tab, setTab] = useState<RightTab>('preview');
  const [openRequest, setOpenRequest] = useState<{ path: string; id: number } | null>(null);
  const [wrap, setWrap] = useState(true);

  // A file that misses the drop zone would make the browser open it and throw the current mod away.
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  const diagnostics = result?.diagnostics ?? NO_DIAGNOSTICS;
  const counts = useMemo(() => countSeverities(diagnostics), [diagnostics]);
  const errors = useMemo(() => diagnostics.filter((d) => d.severity === 'error'), [diagnostics]);

  const showProblems = useCallback(() => setTab('problems'), []);
  const openFile = useCallback((path: string) => {
    setTab('preview');
    setOpenRequest((r) => ({ path, id: (r?.id ?? 0) + 1 }));
  }, []);
  const { reset } = api;
  const startOver = useCallback(() => {
    reset();
    setOpenRequest(null);
    setTab('preview');
  }, [reset]);

  if (!analysis || !settings) {
    return (
      <div className="flex min-h-screen flex-col">
        <Header />
        <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-8">
          <DropZone busy={api.phase === 'loading'} busyLabel={api.loadingLabel} error={api.error} onUpload={api.ingest} />
          <LayoutGuide />
        </main>
        <footer className="border-t border-line px-4 py-4 text-center text-xs text-fg-subtle">
          Psych2VSlice is MIT licensed. It is not affiliated with Funkin&apos; Crew Inc. or the Psych Engine team.
        </footer>
      </div>
    );
  }

  const modId = slugify(settings.mod.modId, 'psych-mod');

  return (
    <div className="flex min-h-screen flex-col">
      <Header onReset={startOver} />

      <main className="mx-auto w-full max-w-[1400px] flex-1 space-y-6 px-4 pb-36 pt-6">
        {api.error ? (
          <Alert
            title="Something went wrong"
            action={
              <button type="button" className="btn" onClick={api.clearError}>
                Dismiss
              </button>
            }
          >
            {api.error}
          </Alert>
        ) : null}

        <ProjectSummary
          analysis={analysis}
          notes={api.notes}
          loading={api.phase === 'loading' ? api.loadingLabel : ''}
          onSelectRoot={api.selectRoot}
        />

        {errors.length > 0 ? (
          <Alert
            title={`${plural(errors.length, 'error')} to fix`}
            action={
              <button type="button" className="btn" onClick={showProblems}>
                Show problems
              </button>
            }
          >
            <ul className="space-y-1">
              {errors.slice(0, 3).map((d, i) => (
                <li key={i} className="break-words">
                  {d.message}
                </li>
              ))}
            </ul>
            {errors.length > 3 ? <p className="mt-1 text-fg-subtle">and {errors.length - 3} more</p> : null}
            <p className="mt-2">You can still download the zip, but the affected parts may not load in V-Slice.</p>
          </Alert>
        ) : null}

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="min-w-0 space-y-6">
            <ModSettingsPanel
              analysis={analysis}
              mod={settings.mod}
              characters={settings.characters}
              result={result}
              onPatch={api.patchMod}
              onFlip={api.setCharacterFlip}
            />
            <SongInspector analysis={analysis} settings={settings} result={result} onPatch={api.patchSong} onReset={api.resetSong} />
          </div>

          <div className="min-w-0 lg:sticky lg:top-4">
            <div role="tablist" aria-label="Output" className="mb-3 flex gap-1 border-b border-line">
              <TabButton id="tab-preview" panel="panel-preview" selected={tab === 'preview'} onSelect={() => setTab('preview')}>
                Preview
              </TabButton>
              <TabButton id="tab-problems" panel="panel-problems" selected={tab === 'problems'} onSelect={() => setTab('problems')}>
                Problems
                <span
                  className={`ml-1.5 rounded-full px-1.5 text-xs tabular-nums ${
                    counts.error > 0 ? 'bg-danger/15 text-danger' : counts.warning > 0 ? 'bg-warn/15 text-warn' : 'bg-canvas-overlay text-fg-muted'
                  }`}
                >
                  {counts.error + counts.warning + counts.info}
                </span>
              </TabButton>
            </div>

            <div className="h-[70vh] min-h-[28rem] lg:h-[calc(100vh-14rem)]">
              <div id="panel-preview" role="tabpanel" aria-labelledby="tab-preview" hidden={tab !== 'preview'} className="h-full">
                {result ? (
                  <CodePreviewer
                    files={result.files}
                    diagnostics={diagnostics}
                    stale={api.stale}
                    openRequest={openRequest}
                    onShowProblems={showProblems}
                  />
                ) : null}
              </div>
              <div id="panel-problems" role="tabpanel" aria-labelledby="tab-problems" hidden={tab !== 'problems'} className="h-full">
                <ProblemsPanel diagnostics={diagnostics} onOpenFile={openFile} />
              </div>
            </div>
          </div>
        </div>
      </main>

      <ExportBar
        fileCount={result?.files.length ?? 0}
        errors={counts.error}
        warnings={counts.warning}
        modId={modId}
        wrap={wrap}
        onWrap={setWrap}
        exporting={api.exporting}
        last={api.lastExport}
        disabled={!result || result.files.length === 0}
        onDownload={() => void api.download(wrap)}
        onShowProblems={showProblems}
      />
    </div>
  );
}
