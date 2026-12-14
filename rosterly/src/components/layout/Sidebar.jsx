import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, Database, X } from 'lucide-react';
import { NAV } from '../../routes.js';
import { useStore } from '../../store/AppStore.jsx';
import { cx } from '../../lib/util.js';
import { Avatar, Tooltip } from '../ui/index.js';

export function Logo({ collapsed }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="7" fill="#6e7bff" />
        <rect x="7" y="8" width="5" height="16" rx="1.5" fill="#fff" />
        <rect x="14" y="8" width="5" height="10" rx="1.5" fill="#fff" opacity=".75" />
        <rect x="21" y="8" width="5" height="13" rx="1.5" fill="#fff" opacity=".5" />
      </svg>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="text-[14.5px] font-semibold tracking-tight text-ink">Rosterly</div>
          <div className="truncate text-[10.5px] text-subtle">Roster Intelligence</div>
        </div>
      )}
    </div>
  );
}

export function Sidebar({ collapsed, onToggle, mobileOpen, onCloseMobile }) {
  const { analysis, ws, repository } = useStore();
  const pendingLeave = ws?.leaves.filter((l) => l.status === 'pending').length || 0;
  const badges = {
    conflicts: analysis ? analysis.summary.critical + analysis.summary.high : 0,
    leave: pendingLeave,
  };
  const user = ws?.settings.user;

  const content = (isMobile) => (
    <div className="flex h-full flex-col">
      <div className={cx('flex h-14 shrink-0 items-center border-b border-line', collapsed && !isMobile ? 'justify-center px-2' : 'justify-between px-4')}>
        <Logo collapsed={collapsed && !isMobile} />
        {isMobile ? (
          <button onClick={onCloseMobile} className="rounded-xs p-1 text-muted hover:text-ink" aria-label="Close navigation">
            <X className="size-4" />
          </button>
        ) : (
          !collapsed && (
            <button onClick={onToggle} className="rounded-xs p-1 text-subtle hover:bg-surface-3 hover:text-ink" aria-label="Collapse sidebar">
              <PanelLeftClose className="size-4" />
            </button>
          )
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {NAV.map((group) => (
          <div key={group.group} className="mb-4">
            {(!collapsed || isMobile) && <div className="mb-1 px-2.5 text-[10.5px] font-medium tracking-[0.08em] text-subtle uppercase">{group.group}</div>}
            {collapsed && !isMobile && <div className="mx-auto mb-2 h-px w-6 bg-line" />}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const badge = item.badge ? badges[item.badge] : 0;
                const link = (
                  <NavLink
                    to={item.path}
                    end={item.path === '/'}
                    onClick={isMobile ? onCloseMobile : undefined}
                    className={({ isActive }) =>
                      cx(
                        'group relative flex h-8 items-center gap-2.5 rounded-sm text-[13px] transition-colors',
                        collapsed && !isMobile ? 'w-9 justify-center' : 'px-2.5',
                        isActive ? 'bg-surface-3 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-full bg-accent" />}
                        <Icon className={cx('size-4 shrink-0', isActive ? 'text-accent-strong' : 'text-muted group-hover:text-ink-2')} strokeWidth={1.85} />
                        {(!collapsed || isMobile) && <span className="flex-1 truncate">{item.label}</span>}
                        {badge > 0 && (!collapsed || isMobile) && (
                          <span className={cx('num rounded-xs px-1.5 text-[11px] font-medium', item.badge === 'conflicts' ? 'bg-bad-soft text-bad' : 'bg-pending-soft text-pending')}>{badge}</span>
                        )}
                        {badge > 0 && collapsed && !isMobile && <span className={cx('absolute top-1.5 right-1.5 size-1.5 rounded-full', item.badge === 'conflicts' ? 'bg-bad' : 'bg-pending')} />}
                      </>
                    )}
                  </NavLink>
                );
                return (
                  <li key={item.path} className={collapsed && !isMobile ? 'flex justify-center' : ''}>
                    {collapsed && !isMobile ? (
                      <Tooltip content={item.label} side="right">
                        {link}
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-line p-2">
        {(!collapsed || isMobile) && (
          <div className="mb-2 flex items-center gap-2 rounded-sm border border-line bg-surface-2/60 px-2.5 py-2 text-[11.5px] text-muted" title="Changes are stored in this browser only. Connect the API to persist to a server.">
            <Database className="size-3.5 shrink-0 text-warn" />
            <span className="truncate">{repository.label} · this browser only</span>
          </div>
        )}
        <div className={cx('flex items-center gap-2.5 rounded-sm px-1.5 py-1.5', collapsed && !isMobile && 'justify-center')}>
          <Avatar name={user?.name || 'Operations Manager'} size={28} />
          {(!collapsed || isMobile) && (
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[12.5px] font-medium text-ink">{user?.name}</div>
              <div className="truncate text-[11px] text-subtle">{ws?.settings.company.name}</div>
            </div>
          )}
        </div>
        {collapsed && !isMobile && (
          <div className="mt-1 flex justify-center">
            <Tooltip content="Expand sidebar" side="right">
              <button onClick={onToggle} className="rounded-xs p-1.5 text-subtle hover:bg-surface-3 hover:text-ink" aria-label="Expand sidebar">
                <PanelLeftOpen className="size-4" />
              </button>
            </Tooltip>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className={cx('fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-surface transition-[width] duration-200 lg:block', collapsed ? 'w-[60px]' : 'w-[240px]')}>{content(false)}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/60" onClick={onCloseMobile} />
          <aside className="absolute inset-y-0 left-0 w-[260px] animate-slide-in border-r border-line bg-surface">{content(true)}</aside>
        </div>
      )}
    </>
  );
}
