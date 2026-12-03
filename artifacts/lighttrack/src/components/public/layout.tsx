import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowRight, Menu, X } from 'lucide-react';
import ortLogo from '@/assets/oneroof-logo.jpg';
export { usePageMeta } from '@/lib/page-meta';

export const NAV = [
  { href: '/', label: 'Home', id: 'home' },
  { href: '/complaint', label: 'Register a Complaint', id: 'poles' },
  { href: '/track', label: 'Track Complaint', id: 'track' },
];

function PublicBrand() {
  return (
    <span className="flex items-center gap-3">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} width={40} height={40} alt="" className="rounded-xl ring-1 ring-lt-inverse/20" />
      <span className="whitespace-nowrap text-lg font-extrabold tracking-tight text-lt-inverse">Nagar<span className="text-lt-orange">jyot</span></span>
    </span>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc]);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f(); window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  const active = (h: string) => (h === '/' ? loc === '/' : loc.startsWith(h) || (h === '/complaint' && loc.startsWith('/pole/')));
  const showMobileRegister = !loc.startsWith('/complaint');

  return (
    <div className={`flex min-h-[100dvh] flex-col bg-background text-lt-body ${showMobileRegister ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0' : ''}`}>
      <header data-surface="dark" className={`sticky top-0 z-[1000] bg-lt-black transition-shadow ${scrolled ? 'shadow-[0_8px_24px_-12px_rgb(var(--lt-black-rgb)/0.55)]' : ''}`}>
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 lg:px-8">
          <Link href="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-orange" data-testid="link-brand-home" aria-label="Nagarjyot home"><PublicBrand /></Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} data-testid={`link-nav-${n.id}`}
                className={`relative rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${active(n.href) ? 'text-lt-inverse' : 'text-lt-inverse/70 hover:text-lt-inverse'}`}>
                {n.label}
                <span className={`absolute inset-x-3.5 -bottom-0.5 h-0.5 origin-left rounded-full bg-primary transition-transform duration-300 ${active(n.href) ? 'scale-x-100' : 'scale-x-0'}`} />
              </Link>
            ))}
            <Link href="/login" data-testid="link-nav-admin" className="ml-3 rounded-lg border border-lt-inverse/25 px-4 py-2 text-sm font-semibold text-lt-inverse transition hover:border-lt-inverse/60 hover:bg-lt-inverse/10">Admin Login</Link>
          </nav>
          <button type="button" className="grid h-11 w-11 place-items-center rounded-lg text-lt-inverse hover:bg-lt-inverse/10 md:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} data-testid="button-mobile-menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {open && (
          <nav className="lt-rise border-t border-lt-inverse/10 px-5 pb-5 pt-2 md:hidden" aria-label="Mobile">
            {[...NAV, { href: '/login', label: 'Admin Login', id: 'admin' }].map((n) => (
              <Link key={n.href} href={n.href} data-testid={`link-mobile-${n.id}`}
                className={`flex items-center justify-between rounded-lg px-3 py-3.5 text-base font-semibold ${active(n.href) ? 'bg-lt-inverse/10 text-lt-inverse' : 'text-lt-inverse/80'}`}>
                {n.label}{active(n.href) && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="flex-1">{children}</main>
      <Footer />
      {showMobileRegister && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgb(0_0_0/0.08)] md:hidden">
          <Link href="/complaint" data-testid="link-mobile-sticky-register"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-lt-black transition-colors hover:bg-lt-orange-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
            Register Complaint <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}

function Footer() {
  const links = [...NAV.map((n) => (n.id === 'poles' ? { ...n, label: 'Register Complaint' } : n)), { href: '/login', label: 'Admin Login', id: 'admin' }];
  return (
    <footer data-surface="dark" className="bg-lt-body text-lt-inverse/75">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 md:grid-cols-[1.4fr_1fr] lg:px-8">
        <div>
          <PublicBrand />
          <p className="mt-4 max-w-md text-sm font-semibold text-lt-inverse">Nagarjyot – Light Pole Complaint Management System</p>
          <p className="mt-1 font-serif text-lg italic text-lt-orange">Brighter Streets. Better Communities.</p>
        </div>
        <div>
          <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-lt-inverse/50">Quick Links</h2>
          <ul className="mt-4 grid grid-cols-2 gap-2.5 text-sm">
            {links.map((l) => <li key={l.href}><Link href={l.href} className="hover:text-lt-inverse" data-testid={`link-footer-${l.id}`}>{l.label}</Link></li>)}
          </ul>
        </div>
      </div>
      <div className="border-t border-lt-inverse/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-6 text-xs md:flex-row md:items-center md:justify-between lg:px-8">
          <p className="max-w-2xl leading-relaxed text-lt-inverse/55" data-testid="text-demo-disclaimer">Demonstration platform. Pole records marked "Demo" are fictional and do not represent real municipal assets. Limited complaint status tracking needs your reference and registered mobile number. Nagarjyot is not an emergency service; for dangerous faults, contact your ward office or emergency services.</p>
          <div className="flex items-center gap-2 text-lt-inverse/60"><span>By</span><img src={ortLogo} alt="ORT" className="h-7 w-auto rounded-sm" /></div>
        </div>
      </div>
    </footer>
  );
}

export function PageHeading({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <section data-surface="dark" className="relative overflow-hidden bg-lt-black text-lt-inverse">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-lt-orange/15 blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-5 pb-12 pt-10 lg:px-8 lg:pb-16 lg:pt-14">
        <p className="lt-rise text-[11px] font-bold uppercase tracking-[0.26em] text-lt-orange">{eyebrow}</p>
        <h1 className="lt-rise mt-2 max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl" style={{ animationDelay: '60ms' }}>{title}</h1>
        <p className="lt-rise mt-3 max-w-2xl text-lt-inverse/75" style={{ animationDelay: '120ms' }}>{sub}</p>
        {children}
      </div>
    </section>
  );
}

/** Small illustrated streetlight visual, tinted per status. */
export function PoleVisual({ seed, status }: { seed: string; status: string }) {
  const on = status === 'Active';
  const hue = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 3;
  const sky = ['var(--lt-text)', 'var(--lt-text)', 'var(--lt-text)'][hue];
  return (
    <div className="relative h-28 overflow-hidden" style={{ background: `linear-gradient(180deg, ${sky}, var(--lt-text))` }} aria-hidden>
      <div className="absolute inset-x-0 bottom-0 h-8 bg-lt-body" />
      <div className="absolute bottom-3.5 left-0 right-0 h-0.5 bg-[repeating-linear-gradient(90deg,rgb(var(--lt-orange-rgb)/0.33)_0_14px,transparent_14px_28px)]" />
      {[22, 58, 86].map((x, i) => (
        <div key={x} className="absolute bottom-8" style={{ left: `${x}%`, opacity: i === 1 ? 1 : 0.45, transform: `scale(${i === 1 ? 1 : 0.7})`, transformOrigin: 'bottom' }}>
          <div className="relative h-16 w-0.5 bg-lt-silver">
            <div className="absolute -left-0.5 top-0 h-0.5 w-5 bg-lt-silver" />
            <div className={`absolute left-3 top-0.5 h-1.5 w-2.5 rounded-b ${on ? 'bg-background' : 'bg-lt-support'}`} />
            {on && <div className="lt-glow absolute left-0 top-1 h-14 w-9 bg-[radial-gradient(ellipse_at_top,rgb(var(--lt-orange-rgb)/0.4),transparent_70%)]" />}
          </div>
        </div>
      ))}
    </div>
  );
}
