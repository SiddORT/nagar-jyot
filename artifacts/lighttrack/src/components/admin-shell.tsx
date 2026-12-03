import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useLogoutAdmin } from '@workspace/api-client-react';
import {
  BarChart3, Bell, BellOff, ChevronDown, FileText, LayoutDashboard, Lightbulb, Loader2, LogOut,
  Map, Menu, MessageSquareWarning, RefreshCw, Settings, WifiOff, X,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToast } from '@/hooks/use-toast';
import { BrandMark } from '@/components/brand';
import { usePageMeta } from '@/lib/page-meta';
import { broadcastAuthChange, errorStatus, sameOrigin, useAuth } from '@/lib/auth';

export const NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/light-poles', label: 'Light Pole Master', icon: Lightbulb },
  { href: '/admin/complaints', label: 'Complaints', icon: MessageSquareWarning },
  { href: '/admin/map', label: 'GIS Map', icon: Map },
  { href: '/admin/analytics', label: 'Ward Analytics', icon: BarChart3 },
  { href: '/admin/reports', label: 'Reports', icon: FileText },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
];

const SIDEBAR_NAV = NAV.filter((item) => item.href !== '/admin/settings');

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'A';
}

function GateScreen({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] grid place-items-center bg-background px-6">
      <div className="lt-rise flex flex-col items-center text-center max-w-sm">{children}</div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const { status, admin, refetch, isFetching } = useAuth(location);
  const qc = useQueryClient();
  const { toast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const logout = useLogoutAdmin({ request: sameOrigin });

  useEffect(() => {
    if (status === 'unauthenticated') {
      qc.clear();
      setLocation('/login', { replace: true });
    }
  }, [status, qc, setLocation]);

  useEffect(() => setMobileOpen(false), [location]);

  const isNavActive = (href: string) => href === '/admin' ? location === '/admin' || location === '/admin/' || location === '/admin/dashboard' : location === href || location.startsWith(`${href}/`);
  const active = NAV.find((n) => isNavActive(n.href)) ?? NAV[0];

  usePageMeta(`${active.label} · Nagarjyot`, `${active.label} in the Nagarjyot municipal streetlight administration portal.`);

  if (status === 'network-error') {
    return (
      <GateScreen>
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-warning/15 text-warning-text"><WifiOff className="h-6 w-6" /></div>
        <h1 className="mt-5 text-xl font-bold text-lt-black">Can't reach the server</h1>
        <p className="mt-2 text-sm text-lt-support">We couldn't verify your session because the connection failed. You have not been signed out.</p>
        <button onClick={() => refetch()} disabled={isFetching} data-testid="button-retry-auth"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-lt-black transition hover:bg-lt-orange-hover disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Try again
        </button>
      </GateScreen>
    );
  }

  if (status !== 'authenticated' || !admin) {
    return (
      <GateScreen>
        <div className="relative grid h-14 w-14 place-items-center rounded-2xl bg-lt-black">
          <span className="lt-glow absolute inset-2 rounded-full bg-lt-orange/40 blur-md" />
          <Lightbulb className="relative h-6 w-6 text-lt-orange" />
        </div>
        <p className="mt-5 text-sm font-medium text-lt-support" role="status" data-testid="status-auth-checking">Verifying your session...</p>
      </GateScreen>
    );
  }

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        qc.clear();
        broadcastAuthChange('logout');
        setLocation('/login', { replace: true });
      },
      onError: (err) => {
        const s = errorStatus(err);
        if (s === 401) {
          qc.clear();
          broadcastAuthChange('logout');
          setLocation('/login', { replace: true });
          return;
        }
        toast({
          variant: 'destructive',
          title: 'Sign out failed',
          description: s === null
            ? 'Could not reach the server. You are still signed in — check your connection and try again.'
            : 'The server could not end your session. You are still signed in — please try again.',
        });
      },
    });
  };

  const sidebar = (
    <nav data-surface="dark" aria-label="Primary" className="flex h-full flex-col bg-lt-black text-lt-inverse">
      <div className="flex items-center justify-between px-5 h-16 border-b border-lt-inverse/10">
        <BrandMark light />
        <button className="lg:hidden grid h-9 w-9 place-items-center rounded-md hover:bg-lt-inverse/10" onClick={() => setMobileOpen(false)} aria-label="Close navigation" data-testid="button-close-nav">
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="px-6 pt-6 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-lt-inverse/45">Operations</p>
      <ul className="flex-1 space-y-0.5 px-3">
        {SIDEBAR_NAV.map((item) => {
          const isActive = isNavActive(item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`link-nav-${item.href.split('/').pop()}`}
                className={`group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-lt-focus ${
                  isActive ? 'bg-lt-inverse/12 text-lt-inverse' : 'text-lt-inverse/75 hover:bg-lt-inverse/6 hover:text-lt-inverse'
                }`}
              >
                <span className={`absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-primary transition-transform origin-left ${isActive ? 'scale-x-100' : 'scale-x-0'}`} aria-hidden="true" />
                <Icon className={`h-[18px] w-[18px] transition-colors ${isActive ? 'text-lt-orange' : 'text-lt-inverse/60 group-hover:text-lt-inverse'}`} aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="m-3 rounded-lg bg-lt-inverse/6 px-4 py-3 text-[11px] leading-relaxed text-lt-inverse/55">
        Light Pole Complaint Management System
      </div>
    </nav>
  );

  return (
    <div className="min-h-[100dvh] bg-background lg:grid lg:grid-cols-[264px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-sm">Skip to content</a>
      <aside className="hidden lg:block sticky top-0 h-[100dvh]">{sidebar}</aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-lt-body/50" onClick={() => setMobileOpen(false)} />
          <div className="lt-rise absolute inset-y-0 left-0 w-[272px] shadow-2xl">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-lt-inverse/85 px-4 backdrop-blur sm:px-6">
          <button className="lg:hidden grid h-9 w-9 place-items-center rounded-md text-lt-black hover:bg-lt-black/8" onClick={() => setMobileOpen(true)} aria-label="Open navigation" data-testid="button-open-nav">
            <Menu className="h-5 w-5" />
          </button>
          <h1 className="text-lg font-bold text-lt-black truncate" data-testid="text-page-title">{active.label}</h1>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
            <Popover>
              <PopoverTrigger asChild>
                <button aria-label="Notifications" data-testid="button-notifications"
                  className="grid h-10 w-10 place-items-center rounded-full text-lt-support transition hover:bg-lt-black/8 hover:text-lt-black focus-visible:outline-2 focus-visible:outline-lt-focus">
                  <Bell className="h-5 w-5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="border-b border-border px-4 py-3 text-sm font-semibold text-lt-black">Notifications</div>
                <div className="flex flex-col items-center px-6 py-8 text-center" data-testid="status-notifications-empty">
                  <div className="grid h-11 w-11 place-items-center rounded-full bg-background text-lt-support"><BellOff className="h-5 w-5" /></div>
                  <p className="mt-3 text-sm font-semibold text-lt-body">No notifications</p>
                  <p className="mt-1 text-xs text-lt-support">Notifications are not available yet. Alerts will appear here once the feature is built.</p>
                </div>
              </PopoverContent>
            </Popover>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button data-testid="button-profile-menu"
                  className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-lt-black text-xs font-bold text-lt-inverse ring-2 ring-lt-orange/60">{initials(admin.name)}</span>
                  <span className="hidden sm:block text-left leading-tight">
                    <span className="block text-sm font-semibold text-lt-body" data-testid="text-admin-name">{admin.name}</span>
                    <span className="block text-[11px] text-lt-support">Administrator</span>
                  </span>
                  <ChevronDown className="h-4 w-4 text-lt-support" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                  <div className="text-sm font-semibold text-lt-body">{admin.name}</div>
                  <div className="text-xs text-lt-support truncate" data-testid="text-admin-email">{admin.email}</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); handleLogout(); }}
                  disabled={logout.isPending}
                  data-testid="button-logout"
                  className="text-danger-text focus:text-danger-text focus:bg-danger/8"
                >
                  {logout.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                  {logout.isPending ? 'Signing out...' : 'Sign out'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main id="main" className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
