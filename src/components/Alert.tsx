import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';

type Tone = 'error' | 'warning' | 'info';

const STYLE: Record<Tone, { box: string; icon: string }> = {
  error: { box: 'border-danger/40 bg-danger/10', icon: 'text-danger' },
  warning: { box: 'border-warn/40 bg-warn/10', icon: 'text-warn' },
  info: { box: 'border-info/40 bg-info/10', icon: 'text-info' },
};

interface AlertProps {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Errors are announced to screen readers right away (role "alert"); the other tones wait their turn. */
export function Alert({ tone = 'error', title, children, action, className = '' }: AlertProps) {
  const Icon = tone === 'error' ? AlertCircle : tone === 'warning' ? AlertTriangle : Info;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 ${STYLE[tone].box} ${className}`}>
      <div className="flex items-start gap-3">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${STYLE[tone].icon}`} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">{title}</p>
          {children ? <div className="mt-1 text-[13px] text-fg-muted">{children}</div> : null}
        </div>
        {action}
      </div>
    </div>
  );
}
