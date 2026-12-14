import { forwardRef, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cx } from '../../lib/util.js';

export function Field({ label, hint, error, children, className, required }) {
  return (
    <label className={cx('flex flex-col gap-1.5', className)}>
      {label && (
        <span className="text-[12.5px] font-medium text-ink-2">
          {label}
          {required && <span className="ml-0.5 text-bad">*</span>}
        </span>
      )}
      {children}
      {error ? <span className="text-[11.5px] text-bad">{error}</span> : hint ? <span className="text-[11.5px] text-subtle">{hint}</span> : null}
    </label>
  );
}

export const Input = forwardRef(function Input({ className, invalid, ...rest }, ref) {
  return <input ref={ref} className={cx('field', className)} aria-invalid={invalid || undefined} {...rest} />;
});

export const Textarea = forwardRef(function Textarea({ className, invalid, ...rest }, ref) {
  return <textarea ref={ref} className={cx('field h-auto min-h-[72px] py-2 leading-snug', className)} aria-invalid={invalid || undefined} {...rest} />;
});

export function Select({ value, onChange, options, className, placeholder, invalid, ...rest }) {
  return (
    <div className={cx('relative', className)}>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        className="field appearance-none pr-7"
        aria-invalid={invalid || undefined}
        {...rest}
      >
        {placeholder != null && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-muted" />
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className, autoFocus }) {
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} className="field pl-8" />
      {value && (
        <button type="button" onClick={() => onChange('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle hover:text-ink" aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, description, disabled }) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-2.5 select-none', disabled && 'cursor-not-allowed opacity-50')}>
      <span
        className={cx(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-xs border transition-colors',
          checked ? 'border-accent bg-accent' : 'border-line-strong bg-surface-2',
        )}
      >
        {checked && <Check className="size-3 text-white" strokeWidth={3} />}
      </span>
      <input type="checkbox" className="sr-only" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {(label || description) && (
        <span className="min-w-0">
          {label && <span className="block text-[13px] text-ink">{label}</span>}
          {description && <span className="block text-[12px] text-muted">{description}</span>}
        </span>
      )}
    </label>
  );
}

export function Toggle({ checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-6 select-none">
      <span className="min-w-0">
        <span className="block text-[13px] text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-[12px] text-muted">{description}</span>}
      </span>
      <span className={cx('relative mt-0.5 inline-flex h-[18px] w-8 shrink-0 rounded-full border transition-colors', checked ? 'border-accent bg-accent' : 'border-line-strong bg-surface-3')}>
        <span className={cx('absolute top-[1px] size-3.5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[15px]' : 'translate-x-[1px]')} />
      </span>
      <input type="checkbox" className="sr-only" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Segmented control. */
export function Segmented({ value, onChange, options, size = 'md', className }) {
  return (
    <div className={cx('inline-flex max-w-full overflow-x-auto rounded-sm border border-line bg-surface p-0.5', className)}>
      {options.map((o) => {
        const Icon = o.icon;
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-xs font-medium whitespace-nowrap transition-colors',
              size === 'sm' ? 'h-6 px-2 text-[12px]' : 'h-7 px-2.5 text-[12.5px]',
              active ? 'bg-surface-3 text-ink shadow-[0_0_0_1px_var(--color-line-strong)]' : 'text-muted hover:text-ink',
            )}
          >
            {Icon && <Icon className="size-3.5" strokeWidth={2} />}
            {o.label}
            {o.count != null && <span className={cx('num text-[11px]', active ? 'text-muted' : 'text-subtle')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Multi-select with search and chips. options: [{value, label, hint}] */
export function MultiSelect({ value = [], onChange, options, placeholder = 'Select…', invalid, max }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const selected = options.filter((o) => value.includes(o.value));
  const filtered = options.filter((o) => (o.label + ' ' + (o.hint || '')).toLowerCase().includes(q.toLowerCase()));
  const toggle = (v) => {
    if (value.includes(v)) onChange(value.filter((x) => x !== v));
    else if (!max || value.length < max) onChange([...value, v]);
  };
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-invalid={invalid || undefined}
        className={cx('field flex h-auto min-h-8 flex-wrap items-center gap-1 py-1 pr-7 text-left', open && 'border-accent')}
      >
        {selected.length === 0 && <span className="text-subtle">{placeholder}</span>}
        {selected.map((o) => (
          <span key={o.value} className="inline-flex h-5 items-center gap-1 rounded-xs bg-surface-3 px-1.5 text-[12px] text-ink">
            {o.label}
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                toggle(o.value);
              }}
              className="text-subtle hover:text-ink"
            >
              <X className="size-3" />
            </span>
          </span>
        ))}
        <ChevronDown className="pointer-events-none absolute top-2.5 right-2 size-3.5 text-muted" />
      </button>
      {open && (
        <div className="absolute z-40 mt-1 w-full animate-pop-in rounded-md border border-line-strong bg-[#151b28] p-1 shadow-pop">
          {options.length > 7 && (
            <div className="p-1">
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" className="field h-7" />
            </div>
          )}
          <div className="max-h-60 overflow-y-auto">
            {filtered.map((o) => {
              const on = value.includes(o.value);
              return (
                <button key={o.value} type="button" onClick={() => toggle(o.value)} className="flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left text-[13px] hover:bg-surface-3">
                  <span className={cx('flex size-3.5 items-center justify-center rounded-[3px] border', on ? 'border-accent bg-accent' : 'border-line-strong')}>{on && <Check className="size-2.5 text-white" strokeWidth={3} />}</span>
                  <span className="flex-1 truncate text-ink">{o.label}</span>
                  {o.hint && <span className="truncate text-[11.5px] text-subtle">{o.hint}</span>}
                </button>
              );
            })}
            {!filtered.length && <div className="px-2 py-3 text-center text-[12px] text-subtle">No matches</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export function WeekdayPicker({ value = [], onChange, max }) {
  const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (
    <div className="flex gap-1">
      {days.map((d, i) => {
        const on = value.includes(i);
        return (
          <button
            key={i}
            type="button"
            title={names[i]}
            onClick={() => {
              if (on) onChange(value.filter((x) => x !== i));
              else onChange(max && value.length >= max ? [...value.slice(1), i] : [...value, i]);
            }}
            className={cx('size-8 rounded-sm border text-[12px] font-medium transition-colors', on ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line-strong bg-surface-2 text-muted hover:text-ink')}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}
