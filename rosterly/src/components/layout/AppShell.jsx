import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar.jsx';
import { Header } from './Header.jsx';
import { CrumbProvider } from './crumbs.jsx';
import { useStore } from '../../store/AppStore.jsx';
import { cx } from '../../lib/util.js';
import { Skeleton, EmptyState, Button } from '../ui/index.js';
import { ServerCrash } from 'lucide-react';

function LoadingSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-4 w-96" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[108px]" />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Skeleton className="h-72 lg:col-span-2" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

export function AppShell() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('rosterly:sidebar') === 'collapsed'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { status, error } = useStore();
  const { pathname } = useLocation();

  useEffect(() => {
    try { localStorage.setItem('rosterly:sidebar', collapsed ? 'collapsed' : 'open'); } catch { /* ignore */ }
  }, [collapsed]);
  useEffect(() => {
    document.querySelector('main')?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <CrumbProvider>
      <div className="min-h-full">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
        <div className={cx('flex min-h-screen flex-col transition-[padding] duration-200', collapsed ? 'lg:pl-[60px]' : 'lg:pl-[240px]')}>
          <Header onOpenMobile={() => setMobileOpen(true)} />
          <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 md:px-6">
            {status === 'loading' && <LoadingSkeleton />}
            {status === 'error' && (
              <EmptyState icon={ServerCrash} title="Couldn't load the workspace" action={<Button onClick={() => window.location.reload()}>Retry</Button>}>
                {error}
              </EmptyState>
            )}
            {status === 'ready' && <Outlet />}
          </main>
        </div>
      </div>
    </CrumbProvider>
  );
}
