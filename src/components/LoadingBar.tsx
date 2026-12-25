export function LoadingBar({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite">
      <p className="mb-2 text-[13px] text-fg-muted">{label}</p>
      <div className="relative h-1 overflow-hidden rounded-full bg-line-muted" aria-hidden="true">
        <div className="sweep absolute inset-y-0 left-0 w-1/3 rounded-full bg-accent" />
      </div>
    </div>
  );
}
