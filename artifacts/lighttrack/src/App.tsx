import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import LoginPage from '@/pages/login';
import { PlaceholderPage } from '@/pages/admin-pages';
import CommandDashboardPage from '@/pages/admin-dashboard';
import LightPolesPage from '@/pages/light-poles';
import PoleDetailPage from '@/pages/pole-detail';
import PublicPolePage from '@/pages/public-pole';
import HomePage from '@/pages/home';
import PublicPolesPage from '@/pages/public-poles';
import TrackPage from '@/pages/track';
import AdminComplaintsPage from '@/pages/admin-complaints';
import AdminComplaintDetailPage from '@/pages/admin-complaint-detail';
import ComplaintRegisterPage from '@/pages/complaint-register';
import { AdminShell } from '@/components/admin-shell';
import { useCrossTabAuthSync } from '@/lib/auth';
import { Route, Switch, useLocation, useSearch, Redirect, Router as WouterRouter } from 'wouter';
import AdminMapPage from '@/pages/admin-map';
import AdminAnalyticsPage from '@/pages/admin-analytics';
import AdminReportsPage from '@/pages/admin-reports';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

const PLACEHOLDERS = ['settings'];

function aliasTo(target: string) {
  return function AliasRedirect() {
    const search = useSearch();
    return <Redirect to={search ? `${target}?${search}` : target} replace />;
  };
}
const GisAlias = aliasTo('/admin/map');
const AnalyticsAlias = aliasTo('/admin/analytics');

function AdminRoutes() {
  return (
    <AdminShell>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/admin" component={CommandDashboardPage} />
          <Route path="/admin/dashboard" component={CommandDashboardPage} />
          <Route path="/admin/light-poles" component={LightPolesPage} />
          <Route path="/admin/light-poles/:code" component={PoleDetailPage} />
          <Route path="/admin/complaints" component={AdminComplaintsPage} />
          <Route path="/admin/complaints/:reference" component={AdminComplaintDetailPage} />
          <Route path="/admin/map" component={AdminMapPage} />
          <Route path="/admin/gis-map" component={GisAlias} />
          <Route path="/admin/analytics" component={AdminAnalyticsPage} />
          <Route path="/admin/ward-analytics" component={AnalyticsAlias} />
          <Route path="/admin/reports" component={AdminReportsPage} />
          {PLACEHOLDERS.map((p) => (
            <Route key={p} path={`/admin/${p}`} component={PlaceholderPage} />
          ))}
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </AdminShell>
  );
}

function Router() {
  useCrossTabAuthSync();
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={HomePage} />
        <Route path="/poles" component={PublicPolesPage} />
        <Route path="/track" component={TrackPage} />
        <Route path="/complaint" component={ComplaintRegisterPage} />
        <Route path="/complaint/register" component={ComplaintRegisterPage} />
        <Route path="/complaint/:poleId" component={ComplaintRegisterPage} />
        <Route path="/login" component={LoginPage} />
        <Route path="/pole/:code" component={PublicPolePage} />
        <Route path="/admin" component={AdminRoutes} />
        <Route path="/admin/*" component={AdminRoutes} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
