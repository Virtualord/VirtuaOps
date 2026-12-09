'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { loginSchema } from '@virtuaops/validation';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';

type LoginValues = {
  email: string;
  password: string;
};

export default function LoginPage() {
  const { login, status } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (status === 'authenticated') router.replace('/');
  }, [status, router]);

  async function onSubmit(values: LoginValues) {
    setServerError('');
    try {
      await login(values);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  function useDemoAccount() {
    form.setValue('email', 'demo@virtuaops.ai', { shouldValidate: true });
    form.setValue('password', 'VirtuaOps!2026', { shouldValidate: true });
  }

  return (
    <div className="min-h-dvh p-3 lg:p-4">
      <div className="mx-auto grid min-h-[calc(100dvh-32px)] max-w-[1500px] overflow-hidden rounded-[34px] border border-border bg-surface shadow-soft lg:grid-cols-[1.02fr_1fr]">
        <section className="ink-panel relative hidden flex-col justify-between overflow-hidden p-10 lg:flex xl:p-14">
          <div
            className="pointer-events-none absolute top-24 -right-24 size-[420px] rounded-full border border-white/10"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute top-40 -right-10 size-64 rounded-full bg-signal/90 blur-[0.5px]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.045]"
            aria-hidden="true"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
            }}
          />

          <div className="relative flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-rail-ink font-mono text-[15px] font-semibold text-rail">
              V.
            </span>
            <div>
              <p className="text-[15px] font-semibold tracking-[-0.02em] text-rail-ink">
                VirtuaOps
              </p>
              <p className="font-mono text-[9.5px] tracking-[0.14em] text-rail-ink/45 uppercase">
                Operations intelligence
              </p>
            </div>
          </div>

          <div className="relative my-10 max-w-[580px]">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-rail-ink/70">
              <Sparkles className="size-3.5 text-signal" aria-hidden="true" />
              AI investigates. People decide.
            </div>
            <h1 className="text-[clamp(3rem,5.4vw,5.25rem)] leading-[0.92] font-semibold tracking-[-0.055em] text-rail-ink">
              Calm control for{' '}
              <span className="inline-flex -translate-y-1 items-center rounded-full bg-signal px-4 pt-0.5 pb-1.5 text-rail">
                consequential
              </span>{' '}
              work.
            </h1>
            <p className="mt-7 max-w-md text-[14.5px] leading-relaxed text-rail-ink/60">
              Evidence-backed support operations. Every refund, reshipment and customer reply moves
              through a human approval before anything changes.
            </p>
          </div>

          <div className="relative grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4">
              <ShieldCheck className="mb-3 size-5 text-signal" aria-hidden="true" />
              <p className="text-[12.5px] font-medium text-rail-ink">Approval is a real gate</p>
              <p className="mt-1 text-[11px] leading-relaxed text-rail-ink/45">
                Consequential actions wait for a named human decision with full scope and evidence.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4">
              <LockKeyhole className="mb-3 size-5 text-rail-ink/70" aria-hidden="true" />
              <p className="text-[12.5px] font-medium text-rail-ink">Tenant isolated by default</p>
              <p className="mt-1 text-[11px] leading-relaxed text-rail-ink/45">
                Organization boundaries are enforced on every request, retrieval and audit entry.
              </p>
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center px-5 py-10 sm:px-10 lg:px-14">
          <div className="w-full max-w-[420px]">
            <div className="mb-10 flex items-center gap-3 lg:hidden">
              <span className="grid size-11 place-items-center rounded-full bg-ink font-mono text-[15px] font-semibold text-signal">
                V.
              </span>
              <div>
                <p className="text-[15px] font-semibold tracking-[-0.02em]">VirtuaOps</p>
                <p className="font-mono text-[9.5px] tracking-[0.14em] text-ink-tertiary uppercase">
                  Operations intelligence
                </p>
              </div>
            </div>

            <p className="eyebrow mb-3">Sign in</p>
            <h2 className="display-title text-[2.6rem] sm:text-[3rem]">Welcome back.</h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-ink-secondary">
              Pick up the queue, review AI investigations, and keep approvals moving.
            </p>

            <form className="mt-8 space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
              {serverError ? (
                <div
                  role="alert"
                  className="rounded-control border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger"
                >
                  {serverError}
                </div>
              ) : null}

              <div>
                <Label htmlFor="email">Work email</Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-tertiary"
                    aria-hidden="true"
                  />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.example"
                    className="pl-10"
                    {...form.register('email')}
                    aria-invalid={Boolean(form.formState.errors.email)}
                  />
                </div>
                <FieldError>{form.formState.errors.email?.message}</FieldError>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                </div>
                <div className="relative">
                  <LockKeyhole
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-tertiary"
                    aria-hidden="true"
                  />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Your password"
                    className="pr-11 pl-10"
                    {...form.register('password')}
                    aria-invalid={Boolean(form.formState.errors.password)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="focus-ring absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-tertiary transition-colors hover:bg-surface-inset hover:text-ink"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <FieldError>{form.formState.errors.password?.message}</FieldError>
              </div>

              <Button
                type="submit"
                size="lg"
                className="mt-2 w-full"
                loading={form.formState.isSubmitting}
              >
                Sign in
                <ArrowRight aria-hidden="true" />
              </Button>
            </form>

            <div className="my-6 flex items-center gap-3 text-[10px] tracking-[0.14em] text-ink-tertiary uppercase">
              <span className="h-px flex-1 bg-border" />
              Demo workspace
              <span className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              onClick={useDemoAccount}
              className="focus-ring flex w-full items-center justify-between rounded-control border border-border bg-surface-raised px-4 py-3 text-left transition-colors hover:border-border-strong"
            >
              <span>
                <span className="block text-[12.5px] font-medium text-ink">
                  Use the seeded account
                </span>
                <span className="block text-[11px] text-ink-tertiary">
                  demo@virtuaops.ai · Narmada Home & Living
                </span>
              </span>
              <ArrowRight className="size-4 text-ink-tertiary" aria-hidden="true" />
            </button>

            <p className="mt-8 text-center text-[12px] text-ink-secondary">
              New to VirtuaOps?{' '}
              <Link
                href="/register"
                className="font-medium text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
              >
                Create a workspace
              </Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
