import {
  LayoutDashboard, CalendarDays, Users, Building2, Workflow, Boxes, Network, CalendarOff, CalendarHeart, ShieldAlert, ChartColumn, Settings, FlaskConical,
} from 'lucide-react';

// Navigation + page metadata. `month: true` shows the month selector in the header.
export const NAV = [
  { group: 'Plan', items: [
    { path: '/', label: 'Overview', icon: LayoutDashboard, month: true },
    { path: '/roster', label: 'Roster Calendar', icon: CalendarDays, month: false },
    { path: '/coverage', label: 'Coverage & Conflicts', icon: ShieldAlert, month: true, badge: 'conflicts' },
    { path: '/scenarios', label: 'Scenario Lab', icon: FlaskConical, month: false },
  ] },
  { group: 'Organisation', items: [
    { path: '/team', label: 'Team Management', icon: Users },
    { path: '/brands', label: 'Brands & Clients', icon: Building2, month: true },
    { path: '/processes', label: 'Processes', icon: Workflow },
    { path: '/pods', label: 'Pods & Teams', icon: Boxes, month: true },
    { path: '/allocation', label: 'Resource Allocation', icon: Network },
  ] },
  { group: 'Time off', items: [
    { path: '/leave', label: 'Leave Management', icon: CalendarOff, badge: 'leave' },
    { path: '/holidays', label: 'Holidays', icon: CalendarHeart },
  ] },
  { group: 'Insights', items: [
    { path: '/reports', label: 'Reports & Analytics', icon: ChartColumn, month: true },
    { path: '/settings', label: 'Settings', icon: Settings },
  ] },
];

export const FLAT_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));

export function routeMeta(pathname) {
  if (pathname === '/') return FLAT_NAV[0];
  const exact = FLAT_NAV.find((i) => i.path === pathname);
  if (exact) return exact;
  const parent = FLAT_NAV.find((i) => i.path !== '/' && pathname.startsWith(i.path + '/'));
  return parent ? { ...parent, child: true } : { label: 'Rosterly', path: pathname };
}
