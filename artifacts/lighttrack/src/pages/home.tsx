import { Link } from 'wouter';
import { ArrowRight, ClipboardList, Lightbulb, QrCode } from 'lucide-react';
import { PublicLayout, usePageMeta } from '@/components/public/layout';

const CARDS = [
  { icon: QrCode, title: 'Report a Streetlight Issue', text: 'Scan the QR code on your light pole and report an issue.', cta: 'Register Complaint', href: '/complaint', id: 'report' },
  { icon: ClipboardList, title: 'Track Your Complaint', text: 'Check current status with your complaint reference and registered mobile number.', cta: 'Check Status', href: '/track', id: 'track' },
  { icon: Lightbulb, title: 'Smart Streetlight Network', text: 'Every registered light pole has a unique identity and QR code.', cta: 'Explore Light Poles', href: '/poles', id: 'explore' },
];

export default function HomePage() {
  usePageMeta('Nagarjyot · Brighter Streets. Better Communities.', 'Report faulty streetlights and contribute to a brighter neighbourhood. Limited complaint status tracking is available with your reference and registered mobile number.');
  return (
    <PublicLayout>
      <section className="relative overflow-hidden bg-background text-lt-black">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 sm:py-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:px-8 lg:py-20">
          <div className="min-w-0">
            <p className="lt-rise inline-flex items-center gap-2 rounded-full border border-lt-hairline bg-card px-3 py-1 text-xs font-semibold text-lt-body">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Neighbourhood streetlight reporting
            </p>
            <h1 className="lt-rise mt-6 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.5rem]" style={{ animationDelay: '80ms' }}>
              Brighter Streets.<br /><span className="text-lt-peach-text">Better Communities.</span>
            </h1>
            <p className="lt-rise mt-6 max-w-xl text-base leading-relaxed text-lt-support sm:text-lg" style={{ animationDelay: '160ms' }}>
              Help us keep our streets safe and illuminated. Report faulty streetlights and save your complaint reference to check its status later.
            </p>
            <div className="lt-rise mt-8 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: '240ms' }}>
              <Link href="/complaint" data-testid="link-hero-register" className="group inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 font-bold text-lt-black transition hover:bg-lt-orange-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
                Register a Complaint <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link href="/track" data-testid="link-hero-track" className="inline-flex h-12 items-center justify-center rounded-xl border border-lt-hairline bg-card px-6 font-semibold text-lt-black transition hover:border-lt-silver focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
                Track Complaint
              </Link>
            </div>
          </div>
          <div className="lt-rise relative min-w-0" style={{ animationDelay: '200ms' }}>
            <div className="overflow-hidden rounded-3xl border border-lt-hairline bg-card p-2 shadow-[0_24px_60px_-36px_rgb(var(--lt-black-rgb)/0.45)]">
              <img src={`${import.meta.env.BASE_URL}login-city.jpg`} alt="" className="aspect-[4/3] w-full rounded-[1.25rem] object-cover" />
            </div>
          </div>
        </div>
      </section>

      <section className="relative z-10 mx-auto max-w-7xl px-5 pb-16 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {CARDS.map((c, i) => (
            <Link key={c.id} href={c.href} data-testid={`card-quick-${c.id}`} style={{ animationDelay: `${300 + i * 80}ms` }}
              className="lt-rise group flex flex-col rounded-2xl border border-card-border bg-card p-6 transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_-28px_rgb(var(--lt-black-rgb)/0.4)] focus-visible:outline-2 focus-visible:outline-lt-focus">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-sidebar-accent text-lt-peach-text transition group-hover:bg-primary group-hover:text-lt-black"><c.icon className="h-5 w-5" /></div>
              <h2 className="mt-5 text-lg font-bold text-lt-black">{c.title}</h2>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-lt-support">{c.text}</p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-lt-black">{c.cta}<ArrowRight className="h-4 w-4 text-lt-peach-text transition-transform group-hover:translate-x-1" /></span>
            </Link>
          ))}
        </div>
      </section>

    </PublicLayout>
  );
}
