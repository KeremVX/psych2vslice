import { useRef, useState, type ChangeEvent, type CSSProperties, type DragEvent } from 'react';
import { FolderOpen, Upload } from 'lucide-react';
import { loadDataTransfer, loadFileList, type LoadedUpload } from '../io/loader';
import { LANE_COLORS } from '../utils/lanes';
import { Alert } from './Alert';
import { LoadingBar } from './LoadingBar';

interface DropZoneProps {
  busy: boolean;
  busyLabel: string;
  error: string | null;
  onUpload(pending: Promise<LoadedUpload>): void;
}

/** Left, down, up and right receptors: the arrow points up, so the others are rotations of it. */
const ARROWS = [
  { rotate: -90, color: LANE_COLORS[0] },
  { rotate: 180, color: LANE_COLORS[1] },
  { rotate: 0, color: LANE_COLORS[2] },
  { rotate: 90, color: LANE_COLORS[3] },
];

/** `webkitdirectory` is not in React's input typings, but every current browser supports it. */
const FOLDER_ATTRS = { webkitdirectory: '', directory: '' } as object;

const carriesFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');

export function DropZone({ busy, busyLabel, error, onUpload }: DropZoneProps) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const enter = (e: DragEvent) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    depth.current++;
    setDragging(true);
  };
  const over = (e: DragEvent) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const leave = (e: DragEvent) => {
    if (!carriesFiles(e)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  };
  const drop = (e: DragEvent) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    if (busy) return;
    // The browser only exposes dropped folders while this handler runs, so the walk starts right here.
    onUpload(loadDataTransfer(e.dataTransfer));
  };

  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length > 0) onUpload(loadFileList(list));
  };

  return (
    <section
      aria-labelledby="drop-title"
      aria-busy={busy}
      data-dragging={dragging}
      onDragEnter={enter}
      onDragOver={over}
      onDragLeave={leave}
      onDrop={drop}
      className={`rounded-xl border border-dashed px-6 py-10 text-center transition-colors sm:px-10 ${
        dragging ? 'border-accent bg-accent-soft' : 'border-line bg-canvas-subtle'
      }`}
    >
      <svg viewBox="0 0 440 100" className="mx-auto h-16 w-auto sm:h-20" aria-hidden="true">
        {ARROWS.map((arrow, i) => (
          <g key={arrow.color} transform={`translate(${i * 113} 0) rotate(${arrow.rotate} 50 50)`}>
            <path className="receptor" d="M50 8 L92 50 H68 V92 H32 V50 H8 Z" style={{ '--lane': arrow.color, '--i': i } as CSSProperties} />
          </g>
        ))}
      </svg>

      <h1 id="drop-title" className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">
        Convert a Psych Engine mod to V-Slice
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-fg-muted">
        Drop a mod folder or a .zip here. You get a Polymod package with your songs, charts, characters and stages, and a Freeplay entry for every
        song.
      </p>

      {error ? (
        <Alert title="That upload could not be used" className="mx-auto mt-6 max-w-xl text-left">
          {error}
        </Alert>
      ) : null}

      <div className="mx-auto mt-6 max-w-xl">
        {busy ? (
          <LoadingBar label={busyLabel} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" className="btn btn-primary h-9 px-4" onClick={() => fileInput.current?.click()}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Choose zip or files
              </button>
              <button type="button" className="btn h-9 px-4" onClick={() => folderInput.current?.click()}>
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                Choose folder
              </button>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-fg-subtle">
              Looks for <code className="font-mono">data/</code>, <code className="font-mono">characters/</code>,{' '}
              <code className="font-mono">stages/</code>, <code className="font-mono">songs/</code>, <code className="font-mono">images/</code>,{' '}
              <code className="font-mono">scripts/</code> and <code className="font-mono">weeks/</code>. A single chart .json or .lua file works too.
              Everything is converted in this tab; nothing leaves your computer.
            </p>
          </>
        )}
      </div>

      <input ref={fileInput} type="file" multiple hidden onChange={picked} />
      <input ref={folderInput} type="file" multiple hidden onChange={picked} {...FOLDER_ATTRS} />
    </section>
  );
}
