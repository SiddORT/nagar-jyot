import { Lightbulb } from 'lucide-react';

export function BrandMark({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lt-inverse/10 ring-1 ring-lt-inverse/20">
        <span className="absolute inset-1 rounded-full bg-lt-orange/30 blur-md" aria-hidden="true" />
        <Lightbulb className="relative h-5 w-5 text-lt-orange" aria-hidden="true" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-lg font-extrabold tracking-tight ${light ? 'text-lt-inverse' : 'text-lt-black'}`}>
            Light<span className={light ? 'text-lt-orange' : 'text-lt-brand-text'}>Track</span>
          </div>
        </div>
      )}
    </div>
  );
}
