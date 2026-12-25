import { RotateCcw, ShieldCheck } from 'lucide-react';

export function Logo({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0d1117" stroke="#30363d" strokeWidth="2" />
      <path d="M14 44V20h13a8 8 0 0 1 0 16H14" fill="none" stroke="#a371f7" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M38 22l12 10-12 10" fill="none" stroke="#3fb950" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface HeaderProps {
  /** Shown while a mod is open. */
  onReset?: () => void;
}

export function Header({ onReset }: HeaderProps) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
        <Logo />
        <span className="text-[15px] font-semibold">Psych2VSlice</span>
        <span className="hidden text-[13px] text-fg-muted sm:inline">Psych Engine mods to V-Slice</span>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-xs text-fg-muted md:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
            Runs in your browser. Nothing is uploaded.
          </span>
          {onReset ? (
            <button type="button" className="btn btn-quiet" onClick={onReset}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Start over
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
