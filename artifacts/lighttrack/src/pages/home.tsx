import { Link } from 'wouter';
import { ArrowRight, ClipboardList, Lightbulb, QrCode } from 'lucide-react';
import { PublicLayout, usePageMeta } from '@/components/public/layout';

const CARDS = [
  { icon: QrCode, title: 'Report a Streetlight Issue', text: 'Scan the QR code on your light pole and report an issue.', cta: 'Register Complaint', href: '/complaint', id: 'report' },
  { icon: ClipboardList, title: 'Track Your Complaint', text: 'Online tracking is not available yet. Keep your complaint reference safe.', cta: 'About Tracking', href: '/track', id: 'track' },
  { icon: Lightbulb, title: 'Smart Streetlight Network', text: 'Every registered light pole has a unique identity and QR code.', cta: 'Explore Light Poles', href: '/poles', id: 'explore' },
];

export default function HomePage() {
  usePageMeta('LightTrack · Brighter Streets. Better Communities.', 'Report faulty streetlights and contribute to a brighter neighbourhood. Online tracking is not yet available.');
  return (
    <PublicLayout>
      <section className="relative isolate overflow-hidden bg-[#0F3537] text-white">
        <img src={`${import.meta.env.BASE_URL}login-city.jpg`} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-60" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,#123F41_10%,#164E50e6_45%,#164E5033_100%)]" />
        <div className="mx-auto max-w-7xl px-5 py-20 sm:py-28 lg:px-8 lg:py-36">
          <p className="lt-rise inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs font-semibold text-white/85 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F3A65A]" /> Neighbourhood streetlight reporting
          </p>
          <h1 className="lt-rise mt-6 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl" style={{ animationDelay: '80ms' }}>
            Brighter Streets.<br /><span className="font-serif font-semibold italic text-[#F7C38D]">Better Communities.</span>
          </h1>
          <p className="lt-rise mt-6 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg" style={{ animationDelay: '160ms' }}>
            Help us keep our streets safe and illuminated. Report faulty streetlights and save your complaint reference for future tracking.
          </p>
          <div className="lt-rise mt-9 flex flex-col gap-3 sm:flex-row" style={{ animationDelay: '240ms' }}>
            <Link href="/complaint" data-testid="link-hero-register" className="group inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#F3A65A] px-6 font-bold text-[#123F41] shadow-[0_10px_30px_-10px_#F3A65A] transition hover:-translate-y-0.5">
              Register a Complaint <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link href="/track" data-testid="link-hero-track" className="inline-flex h-12 items-center justify-center rounded-xl border border-white/30 bg-white/5 px-6 font-semibold text-white backdrop-blur transition hover:bg-white/15">
              Track Complaint
            </Link>
          </div>
        </div>
      </section>

      <section className="relative z-10 mx-auto -mt-12 max-w-7xl px-5 pb-16 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {CARDS.map((c, i) => (
            <Link key={c.id} href={c.href} data-testid={`card-quick-${c.id}`} style={{ animationDelay: `${300 + i * 80}ms` }}
              className="lt-rise group flex flex-col rounded-2xl border border-[#E1E8E4] bg-white p-6 shadow-[0_18px_40px_-24px_rgba(22,78,80,0.45)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-24px_rgba(22,78,80,0.6)]">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-[#164E50] text-white transition group-hover:bg-[#1d6163]"><c.icon className="h-5 w-5" /></div>
              <h2 className="mt-5 text-lg font-bold text-[#164E50]">{c.title}</h2>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[#64716D]">{c.text}</p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#164E50]">{c.cta}<ArrowRight className="h-4 w-4 text-[#E08A2E] transition-transform group-hover:translate-x-1" /></span>
            </Link>
          ))}
        </div>
      </section>

    </PublicLayout>
  );
}
