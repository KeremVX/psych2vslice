import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, Copy, FileText, Info, PanelLeft, X } from 'lucide-react';
import type { BinaryOutput, Diagnostic, OutputFile, Severity } from '../types/project';
import { copyText } from '../utils/clipboard';
import { formatBytes, plural } from '../utils/format';
import { blockCommentStarts, tokenizeLine, type Language, type Token } from '../utils/highlight';
import { defaultTabs, groupFiles, labelPaths, remapTabs, SEVERITY_ORDER, type FileGroup } from '../utils/resultView';

const LINE_H = 20;
/** Above this many lines only the visible window is rendered. */
const VIRTUAL_FROM = 1500;
const OVERSCAN = 40;
/** Files listed per group before "Show all". */
const GROUP_LIMIT = 40;

const countLines = (text: string): number => {
  let n = 1;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
  return n;
};

/* ------------------------------------------------------------------ */
/* Code view                                                            */
/* ------------------------------------------------------------------ */

interface CodeViewProps {
  text: string;
  language: Language;
  /** Scrolls back to the top when this changes (another file was opened). */
  resetKey: string;
}

function CodeView({ text, language, resetKey }: CodeViewProps) {
  const lines = useMemo(() => text.split('\n'), [text]);
  const starts = useMemo(() => blockCommentStarts(lines, language), [lines, language]);
  const widest = useMemo(() => lines.reduce((max, line) => Math.max(max, Math.min(line.length, 400)), 0), [lines]);
  const gutter = String(lines.length).length + 2;
  const virtual = lines.length > VIRTUAL_FROM;

  const scroller = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState({ row: 0, height: 600 });

  useEffect(() => {
    scroller.current?.scrollTo?.(0, 0);
    setWin((w) => (w.row === 0 ? w : { ...w, row: 0 }));
  }, [resetKey]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setWin((w) => (w.height === el.clientHeight ? w : { ...w, height: el.clientHeight }));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const first = virtual ? Math.max(0, win.row - OVERSCAN) : 0;
  const last = virtual ? Math.min(lines.length, win.row + Math.ceil(win.height / LINE_H) + OVERSCAN) : lines.length;

  const rows = useMemo(() => {
    const out: Token[][] = [];
    for (let i = first; i < last; i++) out.push(tokenizeLine(lines[i] ?? '', language, starts[i] ?? false).tokens);
    return out;
  }, [lines, starts, language, first, last]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const row = Math.floor(el.scrollTop / LINE_H);
    setWin((w) => (w.row === row ? w : { ...w, row }));
  };

  return (
    <div
      ref={scroller}
      tabIndex={0}
      role="region"
      aria-label="File contents"
      onScroll={virtual ? onScroll : undefined}
      className="h-full overflow-auto bg-canvas font-mono text-xs leading-5"
    >
      <div className="relative" style={{ minWidth: `${gutter + widest + 4}ch`, height: virtual ? lines.length * LINE_H : undefined }}>
        <div style={virtual ? { position: 'absolute', top: first * LINE_H, left: 0, right: 0 } : undefined}>
          {rows.map((tokens, i) => (
            <div key={first + i} className="flex h-5">
              <span
                className="sticky left-0 shrink-0 select-none bg-canvas pr-3 text-right text-fg-subtle"
                style={{ width: `${gutter}ch` }}
                aria-hidden="true"
              >
                {first + i + 1}
              </span>
              <span className="whitespace-pre pr-6">
                {tokens.map((t, j) =>
                  t.cls ? (
                    <span key={j} className={t.cls}>
                      {t.text}
                    </span>
                  ) : (
                    t.text
                  ),
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BinaryNotice({ file }: { file: BinaryOutput }) {
  const size = typeof file.source === 'function' ? null : file.source.size;
  return (
    <div className="grid h-full place-items-center bg-canvas p-8 text-center">
      <div>
        <p className="text-sm font-medium text-fg">No preview for this file</p>
        <p className="mt-1 text-xs text-fg-muted">
          {size === null ? 'It is generated in your browser while the zip is built.' : `${formatBytes(size)}. It is copied into the zip unchanged.`}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* File explorer                                                        */
/* ------------------------------------------------------------------ */

const DOT: Record<Severity, string> = { error: 'bg-danger', warning: 'bg-warn', info: 'bg-info' };

interface ExplorerProps {
  groups: FileGroup[];
  active: string | null;
  worst: Map<string, Severity>;
  onOpen(path: string): void;
}

function Explorer({ groups, active, worst, onOpen }: ExplorerProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <nav
      aria-label="Generated files"
      className="max-h-48 shrink-0 overflow-y-auto border-b border-line bg-canvas-subtle pb-2 md:max-h-none md:w-60 md:border-b-0 md:border-r"
    >
      {groups.map((group) => {
        const all = expanded[group.group] === true;
        const shown = all ? group.files : group.files.slice(0, GROUP_LIMIT);
        const labels = labelPaths(shown.map((f) => f.path));
        return (
          <section key={group.group}>
            <h3 className="px-3 pb-1 pt-3 text-xs font-medium text-fg-muted">
              {group.label} <span className="text-fg-subtle">{group.files.length}</span>
            </h3>
            <ul>
              {shown.map((file) => {
                const on = file.path === active;
                const severity = worst.get(file.path);
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      title={file.path}
                      aria-current={on ? 'true' : undefined}
                      onClick={() => onOpen(file.path)}
                      className={`flex w-full items-center gap-2 px-3 py-1 text-left text-[13px] ${
                        on ? 'bg-accent-soft text-fg' : `${file.type === 'binary' ? 'text-fg-subtle' : 'text-fg-muted'} hover:bg-canvas-overlay hover:text-fg`
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{labels.get(file.path)}</span>
                      {severity ? (
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[severity]}`}>
                          <span className="sr-only">{severity === 'info' ? 'has a note' : `has a ${severity}`}</span>
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            {group.files.length > GROUP_LIMIT && !all ? (
              <button
                type="button"
                className="px-3 py-1 text-xs text-info hover:underline"
                onClick={() => setExpanded((e) => ({ ...e, [group.group]: true }))}
              >
                Show all {group.files.length}
              </button>
            ) : null}
          </section>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Previewer                                                            */
/* ------------------------------------------------------------------ */

interface View {
  tabs: string[];
  active: string | null;
}

interface CodePreviewerProps {
  files: OutputFile[];
  diagnostics: Diagnostic[];
  /** The preview still shows the previous settings. */
  stale: boolean;
  /** Asks for a file to be opened; `id` changes with every request, so the same file can be requested twice. */
  openRequest: { path: string; id: number } | null;
  onShowProblems(): void;
}

export function CodePreviewer({ files, diagnostics, stale, openRequest, onShowProblems }: CodePreviewerProps) {
  const [view, setView] = useState<View>(() => {
    const tabs = defaultTabs(files);
    return { tabs, active: tabs[0] ?? null };
  });
  const [explorerOpen, setExplorerOpen] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 768px)').matches : true,
  );
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const copyTimer = useRef<number | undefined>(undefined);
  const previousFiles = useRef(files);
  const handledRequest = useRef(0);

  // Settings can rename files; keep the open tabs pointing at the renamed ones.
  useEffect(() => {
    const before = previousFiles.current;
    if (before === files) return;
    previousFiles.current = files;
    setView((v) => {
      let tabs = remapTabs(v.tabs, before, files);
      const moved = v.active ? remapTabs([v.active], before, files)[0] : undefined;
      if (tabs.length === 0) tabs = defaultTabs(files);
      return { tabs, active: moved && tabs.includes(moved) ? moved : (tabs[0] ?? null) };
    });
  }, [files]);

  useEffect(() => {
    if (!openRequest || openRequest.id === handledRequest.current) return;
    handledRequest.current = openRequest.id;
    setView((v) => ({ tabs: v.tabs.includes(openRequest.path) ? v.tabs : [...v.tabs, openRequest.path], active: openRequest.path }));
  }, [openRequest]);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  useEffect(() => setCopy('idle'), [view.active]);

  const byPath = useMemo(() => new Map(files.map((f) => [f.path, f] as const)), [files]);
  const groups = useMemo(() => groupFiles(files), [files]);
  const tabLabels = useMemo(() => labelPaths(view.tabs), [view.tabs]);
  const worst = useMemo(() => {
    const map = new Map<string, Severity>();
    for (const d of diagnostics) {
      if (!d.output) continue;
      const current = map.get(d.output);
      if (!current || SEVERITY_ORDER.indexOf(d.severity) < SEVERITY_ORDER.indexOf(current)) map.set(d.output, d.severity);
    }
    return map;
  }, [diagnostics]);

  const activePath = view.active;
  const file = activePath ? byPath.get(activePath) : undefined;
  const text = file?.type === 'text' ? file.content : undefined;
  const bytes = useMemo(() => (text === undefined ? 0 : new TextEncoder().encode(text).length), [text]);
  const lineCount = useMemo(() => (text === undefined ? 0 : countLines(text)), [text]);
  const problems = useMemo(() => (activePath ? diagnostics.filter((d) => d.output === activePath) : []), [diagnostics, activePath]);

  const open = (path: string) => setView((v) => ({ tabs: v.tabs.includes(path) ? v.tabs : [...v.tabs, path], active: path }));
  const close = (path: string) =>
    setView((v) => {
      const index = v.tabs.indexOf(path);
      if (index < 0) return v;
      const tabs = v.tabs.filter((p) => p !== path);
      return { tabs, active: v.active === path ? (tabs[Math.min(index, tabs.length - 1)] ?? null) : v.active };
    });

  const doCopy = async () => {
    if (text === undefined) return;
    const ok = await copyText(text);
    setCopy(ok ? 'done' : 'failed');
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopy('idle'), 1800);
  };

  return (
    <section className="panel flex h-full min-h-[28rem] flex-col overflow-hidden" aria-label="Preview of the generated files">
      <div className="flex items-stretch border-b border-line bg-canvas-subtle">
        <button
          type="button"
          className="btn btn-quiet m-1 h-7 w-7 shrink-0 px-0"
          aria-label="Show or hide the file list"
          aria-pressed={explorerOpen}
          title="File list"
          onClick={() => setExplorerOpen((o) => !o)}
        >
          <PanelLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <div role="tablist" aria-label="Open files" className="flex min-w-0 flex-1 overflow-x-auto">
          {view.tabs.map((path) => {
            const on = path === activePath;
            const label = tabLabels.get(path) ?? path;
            return (
              <div
                key={path}
                role="presentation"
                className={`relative flex shrink-0 items-center border-r border-line ${on ? 'bg-canvas text-fg' : 'text-fg-muted hover:bg-canvas-overlay'}`}
              >
                {on ? <span className="absolute inset-x-0 top-0 h-0.5 bg-accent" aria-hidden="true" /> : null}
                <button
                  type="button"
                  role="tab"
                  aria-selected={on}
                  title={path}
                  className={`max-w-[15rem] truncate py-2 pl-3 pr-1 text-[13px] ${byPath.has(path) ? '' : 'line-through'}`}
                  onClick={() => setView((v) => ({ ...v, active: path }))}
                >
                  {label}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${label}`}
                  className="mr-1 grid h-5 w-5 place-items-center rounded text-fg-subtle hover:bg-line-muted hover:text-fg"
                  onClick={() => close(path)}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
        {stale ? <span className="flex items-center px-3 text-xs text-fg-subtle">Updating</span> : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {explorerOpen ? <Explorer groups={groups} active={activePath} worst={worst} onOpen={open} /> : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {activePath ? (
            <div className="flex items-center gap-3 border-b border-line bg-canvas-subtle px-3 py-1.5 text-xs text-fg-muted">
              <span className="min-w-0 flex-1 truncate font-mono" title={activePath}>
                {activePath}
              </span>
              {text !== undefined ? (
                <>
                  <span className="hidden shrink-0 sm:inline">
                    {plural(lineCount, 'line')}, {formatBytes(bytes)}
                  </span>
                  <button type="button" className="btn h-7 px-2 text-xs" onClick={doCopy}>
                    {copy === 'done' ? <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    {copy === 'done' ? 'Copied' : copy === 'failed' ? 'Copy failed' : 'Copy'}
                  </button>
                  <span className="sr-only" role="status">
                    {copy === 'done' ? 'Copied to the clipboard' : ''}
                  </span>
                </>
              ) : null}
            </div>
          ) : null}

          {problems.length > 0 ? (
            <ul className="border-b border-line bg-canvas-subtle text-xs">
              {problems.slice(0, 3).map((d, i) => {
                const message = activePath && d.message.startsWith(`${activePath}: `) ? d.message.slice(activePath.length + 2) : d.message;
                const Icon = d.severity === 'error' ? AlertCircle : d.severity === 'warning' ? AlertTriangle : Info;
                const tone = d.severity === 'error' ? 'text-danger' : d.severity === 'warning' ? 'text-warn' : 'text-info';
                return (
                  <li key={i} className="flex items-start gap-2 px-3 py-1.5 text-fg-muted">
                    <Icon className={`mt-px h-3.5 w-3.5 shrink-0 ${tone}`} aria-hidden="true" />
                    <span className="min-w-0 break-words">{message}</span>
                  </li>
                );
              })}
              {problems.length > 3 ? (
                <li className="px-3 py-1.5">
                  <button type="button" className="text-info hover:underline" onClick={onShowProblems}>
                    {problems.length - 3} more in Problems
                  </button>
                </li>
              ) : null}
            </ul>
          ) : null}

          <div className="min-h-0 flex-1">
            {file?.type === 'text' ? (
              <CodeView text={file.content} language={file.language} resetKey={file.path} />
            ) : file?.type === 'binary' ? (
              <BinaryNotice file={file} />
            ) : (
              <div className="grid h-full place-items-center bg-canvas p-8 text-center text-[13px] text-fg-muted">
                {activePath ? 'This file is not generated with the current settings.' : 'Pick a file from the list to preview it.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
