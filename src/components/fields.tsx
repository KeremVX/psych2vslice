import { useId, useState, type ReactNode } from 'react';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  children: (control: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

/** Label + control + hint/error, wired together for assistive technology. */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children({ id, describedBy: note ? noteId : undefined, invalid: Boolean(error) })}
      {note ? (
        <p id={noteId} className={error ? 'mt-1 text-xs text-danger' : 'hint'}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  hint?: ReactNode;
  error?: string | null;
  placeholder?: string;
  /** id of a `<datalist>` with suggestions. */
  list?: string;
  /** Identifier-like value: monospace, no spell checking. */
  code?: boolean;
  className?: string;
}

export function TextField({ label, value, onChange, hint, error, placeholder, list, code, className }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          type="text"
          className={code ? 'input font-mono text-xs' : 'input'}
          value={value}
          placeholder={placeholder}
          list={list}
          autoComplete="off"
          spellCheck={!code}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

interface TextAreaFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  hint?: ReactNode;
  rows?: number;
  className?: string;
}

export function TextAreaField({ label, value, onChange, hint, rows = 3, className }: TextAreaFieldProps) {
  return (
    <Field label={label} hint={hint} className={className}>
      {({ id, describedBy }) => (
        <textarea
          id={id}
          className="input"
          rows={rows}
          value={value}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange(value: string): void;
  hint?: ReactNode;
  className?: string;
}

export function SelectField({ label, value, options, onChange, hint, className }: SelectFieldProps) {
  return (
    <Field label={label} hint={hint} className={className}>
      {({ id, describedBy }) => (
        <select id={id} className="input pr-8" value={value} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
}

/** Keeps what is being typed in a draft, so clearing the field to type a new number does not snap back. */
export function NumberField({ label, value, onChange, min, max, step = 1, hint, error, className }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          type="number"
          inputMode="numeric"
          className="input tabular-nums"
          min={min}
          max={max}
          step={step}
          value={draft ?? String(value)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const n = Number(raw);
            if (raw.trim() !== '' && Number.isFinite(n)) onChange(n);
          }}
          onBlur={() => setDraft(null)}
        />
      )}
    </Field>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, label, hint, disabled }: ToggleProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent-strong disabled:cursor-not-allowed"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="min-w-0">
        <label htmlFor={id} className={`cursor-pointer text-[13px] ${disabled ? 'text-fg-subtle' : 'text-fg'}`}>
          {label}
        </label>
        {hint ? (
          <p id={hintId} className="text-xs text-fg-subtle">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

interface PanelProps {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Panel({ title, description, action, className = '', children }: PanelProps) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-head">
        <div className="min-w-0 flex-1">
          <h2 className="panel-title">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-fg-muted">{description}</p> : null}
        </div>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}
