import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useLoginAdmin, getGetCurrentAdminQueryKey } from '@workspace/api-client-react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Info, Loader2, Lock, Mail, ShieldCheck, WifiOff } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { BrandMark } from '@/components/brand';
import { usePageMeta } from '@/lib/page-meta';
import ortLogo from '@assets/onerooftech_logo_1796265132138.jpg';
import { broadcastAuthChange, errorStatus, sameOrigin, useAuth } from '@/lib/auth';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email address').max(254).email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password').max(72, 'Password is too long'),
  rememberMe: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  usePageMeta('Admin Login · Nagarjyot', 'Sign in to the Nagarjyot administration portal for authorized municipal staff.');
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { status } = useAuth();
  const [showPw, setShowPw] = useState(false);
  const [formError, setFormError] = useState<{ kind: 'auth' | 'network' | 'server'; text: string } | null>(null);
  const [forgotNote, setForgotNote] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const login = useLoginAdmin({ request: sameOrigin });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', rememberMe: false },
  });
  const { register, handleSubmit, formState: { errors } } = form;

  useEffect(() => {
    if (status === 'authenticated') setLocation('/admin', { replace: true });
  }, [status, setLocation]);

  const onSubmit = (values: FormValues) => {
    setFormError(null);
    login.mutate(
      { data: values },
      {
        onSuccess: (admin) => {
          qc.clear();
          qc.setQueryData(getGetCurrentAdminQueryKey(), admin);
          broadcastAuthChange('login');
          setLocation('/admin', { replace: true });
        },
        onError: (err) => {
          const s = errorStatus(err);
          form.setValue('password', '');
          setShakeKey((k) => k + 1);
          if (s === 401 || s === 403 || s === 400)
            setFormError({ kind: 'auth', text: 'The email or password is incorrect. Please check and try again.' });
          else if (s === 429)
            setFormError({ kind: 'server', text: 'Too many sign-in attempts. Please wait a moment before trying again.' });
          else if (s === null)
            setFormError({ kind: 'network', text: 'Unable to reach the server. Check your connection and try again.' });
          else setFormError({ kind: 'server', text: 'The server could not complete sign-in. Please try again shortly.' });
        },
      },
    );
  };

  const pending = login.isPending;

  return (
    <div className="min-h-[100dvh] w-full grid lg:grid-cols-[1.05fr_1fr] bg-lt-light-silver">
      {/* Brand panel */}
      <aside data-surface="dark" className="relative overflow-hidden bg-lt-black text-lt-inverse flex flex-col justify-between px-6 py-8 sm:px-10 lg:px-14 lg:py-12 min-h-[260px]">
        <img
          src={`${import.meta.env.BASE_URL}login-city.jpg`}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-45 mix-blend-luminosity"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-lt-black/70 via-lt-black/55 to-lt-body/95" aria-hidden="true" />
        <div className="lt-glow absolute -top-24 right-[-6rem] h-80 w-80 rounded-full bg-lt-orange/25 blur-3xl" aria-hidden="true" />

        <div className="relative lt-rise">
          <BrandMark light />
        </div>

        <div className="relative max-w-md mt-10 lg:mt-0 lt-rise" style={{ animationDelay: '120ms' }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-lt-orange">
            Light Pole Complaint Management System
          </p>
          <h2 className="mt-4 font-serif text-3xl sm:text-4xl lg:text-[2.85rem] leading-[1.1]">
            Smart Streetlight Monitoring &amp; Complaint Resolution
          </h2>
          <p className="mt-5 hidden sm:block text-lt-silver leading-relaxed">
            A secure workspace for municipal staff responsible for keeping every street in the city lit.
          </p>
        </div>

        <div className="relative hidden lg:flex items-center gap-2 text-xs text-lt-silver/80">
          <ShieldCheck className="h-4 w-4 text-lt-orange" aria-hidden="true" />
          Authorized municipal personnel only. Sessions are protected and monitored.
        </div>
      </aside>

      {/* Form */}
      <main className="flex flex-col items-center justify-center gap-6 px-5 py-10 sm:px-10">
        <div className="w-full max-w-[420px] rounded-2xl bg-card p-7 sm:p-9 shadow-[0_24px_60px_-30px_rgb(var(--lt-black-rgb)/0.35)] border border-card-border lt-rise" style={{ animationDelay: '80ms' }}>
          <h1 className="text-[1.75rem] font-bold text-lt-black tracking-tight">Welcome Back</h1>
          <p className="mt-1.5 text-sm text-lt-support">Sign in to access the administration portal.</p>

          {formError && (
            <div
              key={shakeKey}
              role="alert"
              data-testid="status-login-error"
              className={`lt-shake mt-6 flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${
                formError.kind === 'network'
                  ? 'border-warning/40 bg-warning/10 text-warning-text'
                  : 'border-danger/30 bg-danger/8 text-danger-text'
              }`}
            >
              {formError.kind === 'network' ? <WifiOff className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />}
              <span>{formError.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-5" aria-busy={pending}>
            <div>
              <label htmlFor="email" className="text-sm font-semibold text-lt-body">Email address</label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-lt-support" aria-hidden="true" />
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  placeholder="name@city.gov"
                  disabled={pending}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  data-testid="input-email"
                  {...register('email', { onChange: () => setFormError(null) })}
                  className="h-11 w-full rounded-lg border border-input bg-lt-off-white/60 pl-10 pr-3 text-[15px] text-lt-body placeholder:text-lt-support/60 outline-none transition focus:border-lt-black focus:bg-card focus:ring-4 focus:ring-lt-black/10 aria-[invalid=true]:border-danger disabled:opacity-60"
                />
              </div>
              {errors.email && <p id="email-error" className="mt-1.5 text-xs font-medium text-danger-text">{errors.email.message}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-semibold text-lt-body">Password</label>
                <button
                  type="button"
                  onClick={() => setForgotNote((v) => !v)}
                  aria-expanded={forgotNote}
                  aria-controls="forgot-note"
                  data-testid="button-forgot-password"
                  className="text-xs font-semibold text-lt-black underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-lt-focus rounded"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-lt-support" aria-hidden="true" />
                <input
                  id="password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  disabled={pending}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  data-testid="input-password"
                  {...register('password', { onChange: () => setFormError(null) })}
                  className="h-11 w-full rounded-lg border border-input bg-lt-off-white/60 pl-10 pr-11 text-[15px] text-lt-body placeholder:text-lt-support/60 outline-none transition focus:border-lt-black focus:bg-card focus:ring-4 focus:ring-lt-black/10 aria-[invalid=true]:border-danger disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  aria-pressed={showPw}
                  data-testid="button-toggle-password"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-md text-lt-support transition hover:bg-lt-black/8 hover:text-lt-black focus-visible:outline-2 focus-visible:outline-lt-focus"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p id="password-error" className="mt-1.5 text-xs font-medium text-danger-text">{errors.password.message}</p>}
              {forgotNote && (
                <div id="forgot-note" role="status" data-testid="status-forgot-password" className="lt-rise mt-3 flex gap-2.5 rounded-lg border border-border bg-lt-black/5 px3 px-3.5 py-3 text-xs leading-relaxed text-lt-black">
                  <Info className="h-4 w-4 shrink-0 mt-px" aria-hidden="true" />
                  <span><strong>Demo placeholder:</strong> self-service password reset is not available yet. Contact your system administrator to reset your password.</span>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none text-sm text-lt-body">
              <Checkbox
                checked={form.watch('rememberMe')}
                onCheckedChange={(c) => form.setValue('rememberMe', c === true)}
                disabled={pending}
                data-testid="checkbox-remember-me"
                className="data-[state=checked]:bg-lt-black data-[state=checked]:border-lt-black"
              />
              Remember me on this device
            </label>

            <button
              type="submit"
              disabled={pending}
              data-testid="button-sign-in"
              className="group relative flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-lt-body shadow-[0_8px_20px_-10px_rgb(var(--lt-orange-rgb)/0.9)] transition hover:bg-primary active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-black disabled:cursor-wait disabled:opacity-80"
            >
              {pending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Signing in...
                </>
              ) : (
                <>
                  Sign In <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="mt-7 border-t border-border pt-5 text-center text-xs text-lt-support">
            Access is restricted to authorized administrators.
          </p>
        </div>
        <footer className="flex items-center justify-center gap-2 text-xs text-lt-support" aria-label="By ORT">
          <span>by</span>
          <img src={ortLogo} alt="ORT" className="h-7 w-auto rounded-sm" />
        </footer>
      </main>
    </div>
  );
}
