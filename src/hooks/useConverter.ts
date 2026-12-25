import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { convertProject, defaultSettings } from '../converters/convertProject';
import { downloadPolymodZip } from '../io/exporter';
import { analyzeFiles } from '../io/analyze';
import type { LoadedUpload } from '../io/loader';
import type { VFile } from '../io/vfs';
import type { Analysis, ConversionResult, ConvertSettings, ModSettings, SongSettings } from '../types/project';
import { slugify } from '../utils/ids';

interface Project {
  files: VFile[];
  name: string;
  notes: string[];
  analysis: Analysis;
  settings: ConvertSettings;
}

export interface ExportSummary {
  fileName: string;
  /** Mod id that was used for the zip name (and for the folder when `wrapped`). */
  modId: string;
  wrapped: boolean;
  fileCount: number;
  size: number;
  skipped: string[];
}

export interface ConverterApi {
  phase: 'empty' | 'loading' | 'ready';
  loadingLabel: string;
  /** Fatal problem while loading (unreadable archive, nothing found, ...). */
  error: string | null;
  /** Non-fatal remarks from the loader. */
  notes: string[];
  analysis: Analysis | null;
  settings: ConvertSettings | null;
  result: ConversionResult | null;
  /** The preview still shows the previous settings (the conversion runs after typing settles). */
  stale: boolean;
  exporting: { percent: number; label: string } | null;
  lastExport: ExportSummary | null;
  ingest(pending: Promise<LoadedUpload>): void;
  reset(): void;
  clearError(): void;
  selectRoot(root: string): void;
  patchMod(patch: Partial<ModSettings>): void;
  patchSong(key: string, patch: Partial<SongSettings>): void;
  resetSong(key: string): void;
  setCharacterFlip(id: string, flipX: boolean | undefined): void;
  download(wrapInFolder: boolean): Promise<void>;
}

/** Lets the browser paint (a loading label, say) before a long synchronous step starts. */
const nextPaint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Shown instead of an empty workspace when nothing in the upload can be converted. */
function nothingToConvert(analysis: Analysis): string {
  const reasons = analysis.diagnostics
    .filter((d) => d.severity === 'error')
    .slice(0, 3)
    .map((d) => d.message);
  const base =
    'No songs, characters, stages or scripts were found. Psych Engine keeps charts in data/<song>/<song>.json, characters in characters/ and stages in stages/. Drop the mod folder itself, or a zip of it.';
  return reasons.length > 0 ? `${base} ${reasons.join(' ')}` : base;
}

export function useConverter(): ConverterApi {
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<{ percent: number; label: string } | null>(null);
  const [lastExport, setLastExport] = useState<ExportSummary | null>(null);
  const ticket = useRef(0);

  // The preview may lag behind while someone types; the export below always converts the latest settings.
  const deferred = useDeferredValue(project);
  const result = useMemo(
    () => (deferred ? convertProject(deferred.analysis, deferred.settings) : null),
    [deferred],
  );

  const ingest = useCallback((pending: Promise<LoadedUpload>) => {
    const mine = ++ticket.current;
    setError(null);
    setLastExport(null);
    setLoading('Reading files');
    void (async () => {
      try {
        const upload = await pending;
        if (mine !== ticket.current) return;
        if (upload.files.length === 0) {
          throw new Error(upload.notes[0] ?? 'No files were found in what you dropped. Drop a Psych Engine mod folder or a .zip.');
        }
        setLoading(`Analysing ${upload.files.length.toLocaleString('en-US')} files`);
        await nextPaint();
        const analysis = await analyzeFiles(upload.files, { fallbackName: upload.name });
        if (mine !== ticket.current) return;
        const found = analysis.songs.length + analysis.characters.length + analysis.stages.length + analysis.weeks.length + analysis.scripts.length;
        if (found === 0) throw new Error(nothingToConvert(analysis));
        setProject({ files: upload.files, name: upload.name, notes: upload.notes, analysis, settings: defaultSettings(analysis) });
      } catch (err) {
        if (mine === ticket.current) {
          setProject(null);
          setError(message(err));
        }
      } finally {
        if (mine === ticket.current) setLoading(null);
      }
    })();
  }, []);

  const reset = useCallback(() => {
    ticket.current++;
    setProject(null);
    setError(null);
    setLoading(null);
    setLastExport(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const selectRoot = useCallback(
    (root: string) => {
      if (!project) return;
      const mine = ++ticket.current;
      setLoading('Analysing the selected folder');
      void (async () => {
        try {
          await nextPaint();
          const analysis = await analyzeFiles(project.files, { root, fallbackName: project.name });
          if (mine === ticket.current) setProject({ ...project, analysis, settings: defaultSettings(analysis) });
        } catch (err) {
          if (mine === ticket.current) setError(message(err));
        } finally {
          if (mine === ticket.current) setLoading(null);
        }
      })();
    },
    [project],
  );

  const update = useCallback((fn: (s: ConvertSettings) => ConvertSettings) => {
    setProject((p) => (p ? { ...p, settings: fn(p.settings) } : p));
  }, []);

  const patchMod = useCallback(
    (patch: Partial<ModSettings>) => update((s) => ({ ...s, mod: { ...s.mod, ...patch } })),
    [update],
  );

  const patchSong = useCallback(
    (key: string, patch: Partial<SongSettings>) =>
      update((s) => (s.songs[key] ? { ...s, songs: { ...s.songs, [key]: { ...s.songs[key], ...patch } } } : s)),
    [update],
  );

  const resetSong = useCallback(
    (key: string) =>
      setProject((p) => {
        if (!p) return p;
        const fresh = defaultSettings(p.analysis).songs[key];
        return fresh ? { ...p, settings: { ...p.settings, songs: { ...p.settings.songs, [key]: fresh } } } : p;
      }),
    [],
  );

  const setCharacterFlip = useCallback(
    (id: string, flipX: boolean | undefined) =>
      update((s) => {
        const characters = { ...s.characters };
        if (flipX === undefined) delete characters[id];
        else characters[id] = { ...characters[id], flipX };
        return { ...s, characters };
      }),
    [update],
  );

  const download = useCallback(
    async (wrapInFolder: boolean) => {
      if (!project) return;
      const modId = slugify(project.settings.mod.modId, 'psych-mod');
      const fileName = `${modId}-vslice.zip`;
      setExporting({ percent: 0, label: 'Converting' });
      setLastExport(null);
      try {
        await nextPaint();
        const fresh = convertProject(project.analysis, project.settings);
        let shown = -1;
        const info = await downloadPolymodZip(fresh.files, fileName, {
          folder: wrapInFolder ? modId : '',
          onProgress: (percent, label) => {
            const whole = Math.round(percent);
            if (whole !== shown) {
              shown = whole;
              setExporting({ percent: whole, label });
            }
          },
        });
        setLastExport({ fileName, modId, wrapped: wrapInFolder, ...info });
      } catch (err) {
        setError(`The zip could not be created: ${message(err)}`);
      } finally {
        setExporting(null);
      }
    },
    [project],
  );

  const phase: ConverterApi['phase'] = loading ? 'loading' : project ? 'ready' : 'empty';
  return {
    phase,
    loadingLabel: loading ?? '',
    error,
    notes: project?.notes ?? [],
    analysis: project?.analysis ?? null,
    settings: project?.settings ?? null,
    result,
    stale: deferred !== project,
    exporting,
    lastExport,
    ingest,
    reset,
    clearError,
    selectRoot,
    patchMod,
    patchSong,
    resetSong,
    setCharacterFlip,
    download,
  };
}
