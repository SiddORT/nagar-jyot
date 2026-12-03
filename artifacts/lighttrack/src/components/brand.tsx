import { Lightbulb } from 'lucide-react';

export function BrandMark({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20">
        <span className="absolute inset-1 rounded-full bg-[#F3A65A]/30 blur-md" aria-hidden="true" />
        <Lightbulb className="relative h-5 w-5 text-[#F3A65A]" aria-hidden="true" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-[#164E50]'}`}>
            Light<span className="text-[#F3A65A]">Track</span>
          </div>
          <div className={`text-[10.5px] font-medium uppercase tracking-[0.14em] ${light ? 'text-white/60' : 'text-[#64716D]'}`}>
            Municipal Administration
          </div>
        </div>
      )}
    </div>
  );
}
