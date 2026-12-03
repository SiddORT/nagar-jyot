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
import ortLogo from '@assets/onerooftech_logo_1796265132138.jpg';
import { broadcastAuthChange, errorStatus, sameOrigin, useAuth } from '@/lib/auth';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email address').max(254).email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password').max(72, 'Password is too long'),
  rememberMe: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  useEffect(() => { document.title = 'Admin Login · LightTrack'; }, []);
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
    <div className="min-h-[100dvh] w-full grid lg:grid-cols-[1.05fr_1fr] bg-background">
      {/* Brand panel */}
      <aside className="relative overflow-hidden bg-[#164E50] text-white flex flex-col justify-between px-6 py-8 sm:px-10 lg:px-14 lg:py-12 min-h-[260px]">
        <img
          src={`${import.meta.env.BASE_URL}login-city.jpg`}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-45 mix-blend-luminosity"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#164E50]/70 via-[#164E50]/55 to-[#0f3a3c]/95" aria-hidden="true" />
        <div className="lt-glow absolute -top-24 right-[-6rem] h-80 w-80 rounded-full bg-[#F3A65A]/25 blur-3xl" aria-hidden="true" />

        <div className="relative lt-rise">
          <BrandMark light />
        </div>

        <div className="relative max-w-md mt-10 lg:mt-0 lt-rise" style={{ animationDelay: '120ms' }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#F3A65A]">
            Light Pole Complaint Management System
          </p>
          <h2 className="mt-4 font-serif text-3xl sm:text-4xl lg:text-[2.85rem] leading-[1.1]">
            Smart Streetlight Monitoring &amp; Complaint Resolution
          </h2>
          <p className="mt-5 hidden sm:block text-white/75 leading-relaxed">
            A secure workspace for municipal staff responsible for keeping every street in the city lit.
          </p>
        </div>

        <div className="relative hidden lg:flex items-center gap-2 text-xs text-white/60">
          <ShieldCheck className="h-4 w-4 text-[#F3A65A]" aria-hidden="true" />
          Authorized municipal personnel only. Sessions are protected and monitored.
        </div>
      </aside>

      {/* Form */}
      <main className="flex flex-col items-center justify-center gap-6 px-5 py-10 sm:px-10">
        <div className="w-full max-w-[420px] rounded-2xl bg-white p-7 sm:p-9 shadow-[0_24px_60px_-30px_rgba(22,78,80,0.35)] border border-card-border lt-rise" style={{ animationDelay: '80ms' }}>
          <h1 className="text-[1.75rem] font-bold text-[#164E50] tracking-tight">Welcome Back</h1>
          <p className="mt-1.5 text-sm text-[#64716D]">Sign in to access the administration portal.</p>

          {formError && (
            <div
              key={shakeKey}
              role="alert"
              data-testid="status-login-error"
              className={`lt-shake mt-6 flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${
                formError.kind === 'network'
                  ? 'border-[#E6A23C]/40 bg-[#E6A23C]/10 text-[#7a5310]'
                  : 'border-[#D9534F]/30 bg-[#D9534F]/8 text-[#a3302c]'
              }`}
            >
              {formError.kind === 'network' ? <WifiOff className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />}
              <span>{formError.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-5" aria-busy={pending}>
            <div>
              <label htmlFor="email" className="text-sm font-semibold text-[#263238]">Email address</label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64716D]" aria-hidden="true" />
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
                  className="h-11 w-full rounded-lg border border-input bg-[#F4F7F5]/60 pl-10 pr-3 text-[15px] text-[#263238] placeholder:text-[#64716D]/60 outline-none transition focus:border-[#164E50] focus:bg-white focus:ring-4 focus:ring-[#164E50]/10 aria-[invalid=true]:border-[#D9534F] disabled:opacity-60"
                />
              </div>
              {errors.email && <p id="email-error" className="mt-1.5 text-xs font-medium text-[#D9534F]">{errors.email.message}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-semibold text-[#263238]">Password</label>
                <button
                  type="button"
                  onClick={() => setForgotNote((v) => !v)}
                  aria-expanded={forgotNote}
                  aria-controls="forgot-note"
                  data-testid="button-forgot-password"
                  className="text-xs font-semibold text-[#164E50] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[#F3A65A] rounded"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64716D]" aria-hidden="true" />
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
                  className="h-11 w-full rounded-lg border border-input bg-[#F4F7F5]/60 pl-10 pr-11 text-[15px] text-[#263238] placeholder:text-[#64716D]/60 outline-none transition focus:border-[#164E50] focus:bg-white focus:ring-4 focus:ring-[#164E50]/10 aria-[invalid=true]:border-[#D9534F] disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  aria-pressed={showPw}
                  data-testid="button-toggle-password"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-md text-[#64716D] transition hover:bg-[#164E50]/8 hover:text-[#164E50] focus-visible:outline-2 focus-visible:outline-[#F3A65A]"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p id="password-error" className="mt-1.5 text-xs font-medium text-[#D9534F]">{errors.password.message}</p>}
              {forgotNote && (
                <div id="forgot-note" role="status" data-testid="status-forgot-password" className="lt-rise mt-3 flex gap-2.5 rounded-lg border border-[#164E50]/15 bg-[#164E50]/5 px3 px-3.5 py-3 text-xs leading-relaxed text-[#164E50]">
                  <Info className="h-4 w-4 shrink-0 mt-px" aria-hidden="true" />
                  <span><strong>Demo placeholder:</strong> self-service password reset is not available yet. Contact your system administrator to reset your password.</span>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none text-sm text-[#263238]">
              <Checkbox
                checked={form.watch('rememberMe')}
                onCheckedChange={(c) => form.setValue('rememberMe', c === true)}
                disabled={pending}
                data-testid="checkbox-remember-me"
                className="data-[state=checked]:bg-[#164E50] data-[state=checked]:border-[#164E50]"
              />
              Remember me on this device
            </label>

            <button
              type="submit"
              disabled={pending}
              data-testid="button-sign-in"
              className="group relative flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#F3A65A] font-semibold text-[#263238] shadow-[0_8px_20px_-10px_rgba(243,166,90,0.9)] transition hover:bg-[#ef9a47] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#164E50] disabled:cursor-wait disabled:opacity-80"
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

          <p className="mt-7 border-t border-border pt-5 text-center text-xs text-[#64716D]">
            Access is restricted to authorized administrators.
          </p>
        </div>
        <footer className="flex items-center justify-center gap-2 text-xs text-[#64716D]" aria-label="By ORT">
          <span>by</span>
          <img src={ortLogo} alt="ORT" className="h-7 w-auto rounded-sm" />
        </footer>
      </main>
    </div>
  );
}
