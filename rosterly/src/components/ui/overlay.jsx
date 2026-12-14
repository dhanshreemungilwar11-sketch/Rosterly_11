import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cx } from '../../lib/util.js';
import { Button } from './core.jsx';

function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md', icon: Icon }) {
  useEscape(open, onClose);
  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-fade-in bg-[#04060b]/70 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className={cx('relative flex max-h-[92vh] w-full animate-pop-in flex-col rounded-t-lg border border-line-strong bg-surface shadow-pop sm:rounded-lg', width)}>
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          {Icon && (
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-surface-2">
              <Icon className="size-4 text-ink-2" strokeWidth={1.75} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            {description && <p className="mt-0.5 text-[12.5px] text-muted">{description}</p>}
          </div>
          <button onClick={onClose} className="rounded-xs p-1 text-muted hover:bg-surface-3 hover:text-ink" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 440 }) {
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70]">
      <div className="absolute inset-0 animate-fade-in bg-[#04060b]/50" onClick={onClose} />
      <aside className="absolute top-0 right-0 flex h-full w-full animate-slide-in flex-col border-l border-line-strong bg-surface shadow-pop" style={{ maxWidth: width }}>
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold text-ink">{title}</h2>
            {subtitle && <div className="mt-0.5 text-[12.5px] text-muted">{subtitle}</div>}
          </div>
          <button onClick={onClose} className="rounded-xs p-1 text-muted hover:bg-surface-3 hover:text-ink" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </aside>
    </div>,
    document.body,
  );
}

/** Dropdown menu anchored to a trigger. items: [{label, icon, onClick, danger, divider}] */
export function Menu({ trigger, items, align = 'right', width = 200 }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  useEscape(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative inline-flex">
      <span onClick={() => setOpen((o) => !o)}>{trigger}</span>
      {open && (
        <div className={cx('absolute top-full z-50 mt-1 animate-pop-in rounded-md border border-line-strong bg-[#151b28] p-1 shadow-pop', align === 'right' ? 'right-0' : 'left-0')} style={{ width }}>
          {items.filter(Boolean).map((it, i) =>
            it.divider ? (
              <div key={i} className="my-1 h-px bg-line" />
            ) : it.header ? (
              <div key={i} className="px-2 pt-1.5 pb-1 text-[11px] font-medium tracking-wide text-subtle uppercase">{it.header}</div>
            ) : (
              <button
                key={i}
                type="button"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.onClick?.();
                }}
                className={cx('flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left text-[13px] disabled:opacity-40', it.danger ? 'text-bad hover:bg-bad-soft' : 'text-ink hover:bg-surface-3')}
              >
                {it.icon && <it.icon className="size-3.5 text-muted" strokeWidth={2} />}
                <span className="flex-1">{it.label}</span>
                {it.hint && <span className="text-[11.5px] text-subtle">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ toasts
const ToastCtx = createContext(null);
const TOAST_ICON = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info };
const TOAST_TONE = { success: 'text-ok', error: 'text-bad', warning: 'text-warn', info: 'text-accent-strong' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (opts) => {
      const id = Math.random().toString(36).slice(2);
      const t = { id, type: 'success', duration: 4200, ...(typeof opts === 'string' ? { title: opts } : opts) };
      setToasts((list) => [...list.slice(-3), t]);
      if (t.duration) setTimeout(() => dismiss(id), t.duration);
    },
    [dismiss],
  );
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2">
          {toasts.map((t) => {
            const Icon = TOAST_ICON[t.type];
            return (
              <div key={t.id} className="pointer-events-auto flex animate-pop-in items-start gap-3 rounded-md border border-line-strong bg-[#151b28] px-3.5 py-3 shadow-pop">
                <Icon className={cx('mt-0.5 size-4 shrink-0', TOAST_TONE[t.type])} strokeWidth={2} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-ink">{t.title}</div>
                  {t.description && <div className="mt-0.5 text-[12px] text-muted">{t.description}</div>}
                  {t.action && (
                    <button
                      onClick={() => {
                        t.action.onClick();
                        dismiss(t.id);
                      }}
                      className="mt-1.5 text-[12px] font-medium text-accent-strong hover:underline"
                    >
                      {t.action.label}
                    </button>
                  )}
                </div>
                <button onClick={() => dismiss(t.id)} className="text-subtle hover:text-ink" aria-label="Dismiss">
                  <X className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ------------------------------------------------------------------ confirm dialog
const ConfirmCtx = createContext(null);

export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const confirm = useCallback((opts) => new Promise((resolve) => setState({ ...opts, resolve })), []);
  const close = (v) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal
        open={!!state}
        onClose={() => close(false)}
        title={state?.title}
        size="sm"
        icon={state?.danger ? AlertTriangle : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              {state?.cancelLabel || 'Cancel'}
            </Button>
            <Button variant={state?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
              {state?.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        <div className="text-[13px] leading-relaxed text-ink-2">{state?.message}</div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmCtx);
