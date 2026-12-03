import { AlertCircle } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center bg-background px-4 py-10">
      <div className="lt-rise w-full max-w-md rounded-2xl border border-card-border bg-card p-7 shadow-xs sm:p-8" data-testid="status-not-found">
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-danger/10 text-danger-text">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="mt-5 lt-eyebrow">Error 404</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-lt-black">
          404 Page Not Found
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-lt-support">
          Did you forget to add the page to the router?
        </p>
      </div>
    </div>
  );
}
