import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronLeft, ChevronRight, CircleHelp, Menu as MenuIcon, Search, Settings, RotateCcw, UserRound, Building2, Users, Boxes, CornerDownLeft } from 'lucide-react';
import { routeMeta, FLAT_NAV } from '../../routes.js';
import { useStore } from '../../store/AppStore.jsx';
import { monthLabel, shiftMonth, relativeTime } from '../../lib/dates.js';
import { cx } from '../../lib/util.js';
import { Avatar, Button, Kbd, Menu, Modal, useConfirm, useToast } from '../ui/index.js';
import { useCrumb } from './crumbs.jsx';
import { Legend } from '../roster/Legend.jsx';

export function MonthSelector({ className, compact }) {
  const { month, setMonth, ws } = useStore();
  const generated = ws?.rosters?.[month] && ws.rosters[month].status !== 'not_generated';
  return (
    <div className={cx('inline-flex h-8 items-center rounded-sm border border-line-strong bg-surface-2', className)}>
      <button onClick={() => setMonth(shiftMonth(month, -1))} className="flex h-full w-7 items-center justify-center text-muted hover:text-ink" aria-label="Previous month">
        <ChevronLeft className="size-4" />
      </button>
      <div className={cx('flex items-center justify-center gap-1.5 border-x border-line px-2 text-[12.5px] font-medium whitespace-nowrap text-ink', compact ? 'min-w-0 sm:min-w-[118px]' : 'min-w-[118px]')}>
        <span className={cx('size-1.5 rounded-full', generated ? 'bg-ok' : 'bg-off')} title={generated ? 'Roster generated' : 'No roster yet'} />
        <span className={compact ? 'hidden sm:inline' : ''}>{monthLabel(month)}</span>
        {compact && <span className="sm:hidden">{monthLabel(month).slice(0, 3)} {month.slice(2, 4)}</span>}
      </div>
      <button onClick={() => setMonth(shiftMonth(month, 1))} className="flex h-full w-7 items-center justify-center text-muted hover:text-ink" aria-label="Next month">
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

function CommandPalette({ open, onClose }) {
  const { ctx } = useStore();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
    }
  }, [open]);

  const results = useMemo(() => {
    if (!ctx) return [];
    const s = q.trim().toLowerCase();
    const pages = FLAT_NAV.map((p) => ({ kind: 'Page', label: p.label, sub: p.group, to: p.path, icon: p.icon }));
    const emps = ctx.employees.map((e) => ({ kind: 'Employee', label: e.name, sub: `${e.code} · ${ctx.podById.get(e.podId)?.name}`, to: `/team/${e.id}`, icon: UserRound }));
    const brands = ctx.brands.map((b) => ({ kind: 'Brand', label: b.name, sub: `${b.code} · ${ctx.podById.get(b.podId)?.name}`, to: `/brands/${b.id}`, icon: Building2 }));
    const pods = ctx.pods.map((p) => ({ kind: 'Pod', label: p.name, sub: `Lead: ${ctx.empById.get(p.leadId)?.name}`, to: `/pods/${p.id}`, icon: Boxes }));
    const all = [...pages, ...emps, ...brands, ...pods];
    if (!s) return [...pages.slice(0, 6), ...emps.slice(0, 3), ...brands.slice(0, 3)];
    return all.filter((r) => (r.label + ' ' + r.sub).toLowerCase().includes(s)).slice(0, 12);
  }, [q, ctx]);

  const go = (r) => {
    navigate(r.to);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Search Rosterly" size="md">
      <div className="-mx-5 -mt-4">
        <div className="relative border-b border-line">
          <Search className="absolute top-1/2 left-5 size-4 -translate-y-1/2 text-subtle" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIdx((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && results[idx]) go(results[idx]);
            }}
            placeholder="Employees, brands, pods, pages…"
            className="h-12 w-full bg-transparent pr-5 pl-12 text-[14px] text-ink outline-none placeholder:text-subtle"
          />
        </div>
        <ul className="max-h-[360px] overflow-y-auto p-2">
          {results.map((r, i) => {
            const Icon = r.icon;
            return (
              <li key={r.kind + r.to}>
                <button
                  onMouseEnter={() => setIdx(i)}
                  onClick={() => go(r)}
                  className={cx('flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left', i === idx ? 'bg-surface-3' : '')}
                >
                  <Icon className="size-4 text-muted" strokeWidth={1.85} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-ink">{r.label}</span>
                    <span className="block truncate text-[11.5px] text-subtle">{r.sub}</span>
                  </span>
                  <span className="text-[11px] text-subtle">{r.kind}</span>
                  {i === idx && <CornerDownLeft className="size-3.5 text-subtle" />}
                </button>
              </li>
            );
          })}
          {!results.length && <li className="px-3 py-8 text-center text-[13px] text-muted">No results for “{q}”</li>}
        </ul>
      </div>
    </Modal>
  );
}

function HelpModal({ open, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="How Rosterly works" description="The scheduling rules in one page" size="lg">
      <div className="grid gap-5 text-[13px] leading-relaxed text-ink-2 md:grid-cols-2">
        <div className="space-y-3">
          <p><span className="font-medium text-ink">Brand-process is the unit of coverage.</span> Each process of a brand has its own operating calendar, shift, minimum staff and weekday overrides. A brand's calendar is separate from each employee's working week.</p>
          <p><span className="font-medium text-ink">Generation.</span> For every Monday–Sunday week the engine gives each person a weekly off. Days that keep every process at minimum score highest, then days where a backup can cover, then preferred weekdays. Coverage always beats preference.</p>
          <p><span className="font-medium text-ink">Backups.</span> Remaining gaps are filled by trained, working colleagues in the same pod whose day stays within the load limit and shift span. Cross-pod backups are suggested but left for you to approve.</p>
          <p><span className="font-medium text-ink">Nothing is silently valid.</span> Every gap, clash or missed rule is listed on Coverage &amp; Conflicts. Critical and high issues block publishing until fixed or acknowledged.</p>
        </div>
        <div className="space-y-4">
          <div>
            <div className="label mb-2">Legend</div>
            <Legend vertical />
          </div>
          <div>
            <div className="label mb-2">Shortcuts</div>
            <div className="flex items-center gap-2"><Kbd>Ctrl</Kbd><Kbd>K</Kbd><span className="text-muted">Search</span></div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function Header({ onOpenMobile }) {
  const { pathname } = useLocation();
  const meta = routeMeta(pathname);
  const crumb = useCrumb();
  const { ws, markNotificationsRead, resetDemo } = useStore();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => {
    document.title = `${crumb || meta.label} · Rosterly`;
  }, [crumb, meta.label]);

  const unread = ws?.notifications.filter((n) => !n.read).length || 0;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur-md md:px-6">
      <button onClick={onOpenMobile} className="rounded-xs p-1.5 text-muted hover:text-ink lg:hidden" aria-label="Open navigation">
        <MenuIcon className="size-5" />
      </button>

      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]">
        <span className="hidden text-subtle sm:inline">{meta.group}</span>
        {meta.group && <span className="hidden text-subtle sm:inline">/</span>}
        {crumb ? (
          <>
            <Link to={meta.path} className="truncate text-muted hover:text-ink">{meta.label}</Link>
            <span className="text-subtle">/</span>
            <span className="truncate font-medium text-ink">{crumb}</span>
          </>
        ) : (
          <span className="truncate font-medium text-ink">{meta.label}</span>
        )}
      </nav>

      <div className="flex items-center gap-1.5">
        {meta.month && !meta.child && <MonthSelector compact />}
        <button onClick={() => setPaletteOpen(true)} className="hidden h-8 items-center gap-2 rounded-sm border border-line-strong bg-surface-2 pr-1.5 pl-2.5 text-[12.5px] text-subtle hover:text-ink-2 md:flex">
          <Search className="size-3.5" />
          <span className="w-28 text-left">Search…</span>
          <Kbd>Ctrl K</Kbd>
        </button>
        <Button variant="ghost" size="icon" className="md:hidden" icon={Search} onClick={() => setPaletteOpen(true)} aria-label="Search" />

        <Menu
          width={340}
          trigger={
            <button className="relative flex size-8 items-center justify-center rounded-sm text-muted hover:bg-surface-3 hover:text-ink" aria-label="Notifications">
              <Bell className="size-4" />
              {unread > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full border-2 border-canvas bg-bad" />}
            </button>
          }
          items={[
            { header: `Notifications${unread ? ` · ${unread} new` : ''}` },
            ...(ws?.notifications.slice(0, 6).map((n) => ({ label: <span className={cx('block text-[12.5px] leading-snug', !n.read ? 'text-ink' : 'text-muted')}>{n.text}<span className="mt-0.5 block text-[11px] text-subtle">{relativeTime(n.at)}</span></span>, onClick: () => navigate(n.link) })) || []),
            !ws?.notifications.length && { label: 'You are all caught up', disabled: true },
            { divider: true },
            { label: 'Mark all as read', onClick: markNotificationsRead, disabled: !unread },
          ]}
        />
        <Button variant="ghost" size="icon" className="hidden sm:inline-flex" icon={CircleHelp} onClick={() => setHelpOpen(true)} aria-label="Help" />
        <Menu
          width={230}
          trigger={
            <button className="ml-1 rounded-full" aria-label="Account menu">
              <Avatar name={ws?.settings.user.name} size={28} />
            </button>
          }
          items={[
            { header: ws?.settings.user.email },
            { label: 'Settings', icon: Settings, onClick: () => navigate('/settings') },
            { label: 'Team directory', icon: Users, onClick: () => navigate('/team') },
            { divider: true },
            {
              label: 'Reset demo data',
              icon: RotateCcw,
              danger: true,
              onClick: async () => {
                const ok = await confirm({ title: 'Reset demo data?', message: 'All changes made in this browser (rosters, leaves, assignments, settings) will be replaced with the original sample dataset.', confirmLabel: 'Reset data', danger: true });
                if (ok) {
                  await resetDemo();
                  toast({ title: 'Demo data restored', description: 'January 2027 roster regenerated from the sample dataset.' });
                  navigate('/');
                }
              },
            },
          ]}
        />
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </header>
  );
}

export function PageHeader({ title, description, actions, children }) {
  return (
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13px] text-muted">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function BackLink({ to, children }) {
  return (
    <Link to={to} className="mb-3 inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-ink">
      <ChevronLeft className="size-3.5" />
      {children}
    </Link>
  );
}

