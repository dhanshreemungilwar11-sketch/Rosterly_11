import { Route, Routes } from 'react-router-dom';
import { AppStoreProvider } from './store/AppStore.jsx';
import { ToastProvider, ConfirmProvider, EmptyState, Button } from './components/ui/index.js';
import { AppShell } from './components/layout/AppShell.jsx';
import Overview from './pages/Overview.jsx';
import RosterCalendar from './pages/RosterCalendar.jsx';
import Team from './pages/Team.jsx';
import EmployeeProfile from './pages/EmployeeProfile.jsx';
import Brands from './pages/Brands.jsx';
import BrandDetail from './pages/BrandDetail.jsx';
import Processes from './pages/Processes.jsx';
import Pods from './pages/Pods.jsx';
import PodDetail from './pages/PodDetail.jsx';
import Allocation from './pages/Allocation.jsx';
import Leave from './pages/Leave.jsx';
import Holidays from './pages/Holidays.jsx';
import Coverage from './pages/Coverage.jsx';
import Scenarios from './pages/Scenarios.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

function NotFound() {
  return (
    <EmptyState icon={Compass} title="Page not found" action={<Link to="/"><Button variant="primary">Back to overview</Button></Link>}>
      The page you were looking for doesn't exist.
    </EmptyState>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AppStoreProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<Overview />} />
              <Route path="roster" element={<RosterCalendar />} />
              <Route path="team" element={<Team />} />
              <Route path="team/:id" element={<EmployeeProfile />} />
              <Route path="brands" element={<Brands />} />
              <Route path="brands/:id" element={<BrandDetail />} />
              <Route path="processes" element={<Processes />} />
              <Route path="pods" element={<Pods />} />
              <Route path="pods/:id" element={<PodDetail />} />
              <Route path="allocation" element={<Allocation />} />
              <Route path="leave" element={<Leave />} />
              <Route path="holidays" element={<Holidays />} />
              <Route path="coverage" element={<Coverage />} />
              <Route path="scenarios" element={<Scenarios />} />
              <Route path="reports" element={<Reports />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </AppStoreProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
