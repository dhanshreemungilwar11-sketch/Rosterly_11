import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cx, TONES, initials, SEVERITY } from '../../lib/util.js';

const BTN = {
  primary: 'bg-accent text-white hover:bg-accent-strong border border-accent/60 shadow-[0_1px_0_rgb(255_255_255/0.12)_inset]',
  secondary: 'bg-surface-2 text-ink border border-line-strong hover:bg-surface-3 hover:border-[#36425a]',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-3 border border-transparent',
  danger: 'bg-bad/90 text-white hover:bg-bad border border-bad/60',
  'danger-ghost': 'text-bad hover:bg-bad-soft border border-transparent',
  success: 'bg-ok/90 text-[#05261a] hover:bg-ok border border-ok/60',
};
const SIZE = {
  xs: 'h-6 px-2 text-[12px] gap-1 rounded-xs',
  sm: 'h-7 px-2.5 text-[12.5px] gap-1.5 rounded-sm',
  md: 'h-8 px-3 text-[13px] gap-1.5 rounded-sm',
  lg: 'h-9 px-4 text-[13.5px] gap-2 rounded-sm',
  icon: 'h-8 w-8 justify-center rounded-sm',
  'icon-sm': 'h-7 w-7 justify-center rounded-sm',
};

export const Button = forwardRef(function Button({ variant = 'secondary', size = 'md', icon: Icon, iconRight: IconRight, loading, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={cx('inline-flex shrink-0 items-center font-medium whitespace-nowrap transition-[background,border,color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-45', BTN[variant], SIZE[size], className)}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : Icon ? <Icon className={size === 'xs' ? 'size-3' : 'size-3.5'} strokeWidth={2} /> : null}
      {children}
      {IconRight && <IconRight className="size-3.5" strokeWidth={2} />}
    </button>
  );
});

export function Badge({ tone = 'neutral', children, dot, className, title }) {
  const t = TONES[tone] || TONES.neutral;
  return (
    <span title={title} className={cx('inline-flex h-5 items-center gap-1.5 rounded-xs px-1.5 text-[11.5px] font-medium whitespace-nowrap', t.bg, t.text, className)}>
      {dot && <span className={cx('size-1.5 rounded-full', t.dot)} />}
      {children}
    </span>
  );
}

export function Dot({ tone = 'neutral', className }) {
  return <span className={cx('inline-block size-2 shrink-0 rounded-full', TONES[tone]?.dot, className)} />;
}

export function SeverityBadge({ severity }) {
  const s = SEVERITY[severity];
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

export function KindBadge({ kind }) {
  if (kind === 'preference') return <Badge tone="neutral">Preference</Badge>;
  if (kind === 'advisory') return <Badge tone="pending">Advisory</Badge>;
  return <Badge tone="accent">Mandatory</Badge>;
}

export function Card({ className, children, ...rest }) {
  return (
    <div className={cx('card', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, icon: Icon, className }) {
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-3', className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && <Icon className="size-4 shrink-0 text-muted" strokeWidth={1.75} />}
        <div className="min-w-0">
          <h3 className="truncate text-[13.5px] font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 truncate text-[12px] text-muted">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="flex min-w-0 flex-wrap items-center gap-1.5">{action}</div>}
    </div>
  );
}

const AVATAR_COLORS = ['#6e7bff', '#34d399', '#f5b544', '#f472b6', '#38bdf8', '#b07cf5', '#f0616d', '#2dd4bf'];
export function Avatar({ name, size = 28, className, ring }) {
  const code = [...(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0);
  const color = AVATAR_COLORS[code % AVATAR_COLORS.length];
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', ring && 'ring-2 ring-surface', className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: color + '26', color }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function Tooltip({ content, children, side = 'top', className }) {
  if (!content) return children;
  return (
    <span className={cx('group/tt relative inline-flex', className)}>
      {children}
      <span
        role="tooltip"
        className={cx(
          'pointer-events-none absolute z-50 hidden w-max max-w-64 rounded-sm border border-line-strong bg-[#1b2232] px-2 py-1 text-[11.5px] leading-snug text-ink shadow-pop group-hover/tt:block',
          side === 'top' && 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
          side === 'bottom' && 'top-full left-1/2 mt-1.5 -translate-x-1/2',
          side === 'right' && 'top-1/2 left-full ml-2 -translate-y-1/2',
          side === 'left' && 'top-1/2 right-full mr-2 -translate-y-1/2',
        )}
      >
        {content}
      </span>
    </span>
  );
}

export function Skeleton({ className }) {
  return <div className={cx('skeleton', className)} />;
}

export function EmptyState({ icon: Icon, title, children, action, className }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {Icon && (
        <div className="mb-3 flex size-10 items-center justify-center rounded-md border border-line-strong bg-surface-2">
          <Icon className="size-5 text-muted" strokeWidth={1.75} />
        </div>
      )}
      <h4 className="text-[14px] font-semibold text-ink">{title}</h4>
      {children && <p className="mt-1 max-w-sm text-[12.5px] text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Progress({ value, tone = 'accent', className, height = 6 }) {
  const t = TONES[tone] || TONES.accent;
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-surface-3', className)} style={{ height }}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', t.dot)} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export function Stat({ label, value, sub, icon: Icon, tone, onClick, className }) {
  const t = tone ? TONES[tone] : null;
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      onClick={onClick}
      className={cx('card group flex flex-col gap-3 p-4 text-left transition-colors', onClick && 'cursor-pointer hover:border-line-strong hover:bg-surface-2', className)}
    >
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        {Icon && (
          <span className={cx('flex size-7 items-center justify-center rounded-sm border border-line', t ? t.bg : 'bg-surface-2')}>
            <Icon className={cx('size-3.5', t ? t.text : 'text-muted')} strokeWidth={2} />
          </span>
        )}
      </div>
      <div className="num text-[26px] leading-none font-semibold tracking-tight text-ink">{value}</div>
      {sub && <div className="text-[12px] text-muted">{sub}</div>}
    </Comp>
  );
}

export function Kbd({ children }) {
  return <kbd className="rounded-xs border border-line-strong bg-surface-2 px-1 font-mono text-[10.5px] text-muted">{children}</kbd>;
}

export function SectionTitle({ children, action }) {
  return (
    <div className="mb-2.5 flex items-center justify-between">
      <h2 className="label">{children}</h2>
      {action}
    </div>
  );
}

export function KeyValue({ items, className }) {
  return (
    <dl className={cx('grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2.5 text-[13px]', className)}>
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
