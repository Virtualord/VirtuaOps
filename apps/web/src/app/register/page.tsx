'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { ArrowLeft, ArrowRight, Building2, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { registerSchema } from '@virtuaops/validation';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { FieldError, FieldHint, Input, Label } from '@/components/ui/input';

type RegisterValues = {
  name: string;
  email: string;
  password: string;
  organizationName: string;
  organizationSlug?: string;
};

export default function RegisterPage() {
  const { register: createAccount, status } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState('');
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      organizationName: '',
      organizationSlug: '',
    },
  });

  useEffect(() => {
    if (status === 'authenticated') router.replace('/');
  }, [status, router]);

  async function onSubmit(values: RegisterValues) {
    setServerError('');
    try {
      await createAccount({
        ...values,
        organizationSlug: values.organizationSlug?.trim() || undefined,
      });
    } catch (error) {
      setServerError(errorMessage(error));
    }
  }

  return (
    <div className="min-h-dvh p-3 lg:p-4">
      <div className="mx-auto grid min-h-[calc(100dvh-32px)] max-w-[1500px] overflow-hidden rounded-[34px] border border-border bg-surface shadow-soft lg:grid-cols-[1fr_0.82fr]">
        <section className="flex items-center justify-center px-5 py-10 sm:px-10 lg:px-14">
          <div className="w-full max-w-[460px]">
            <Link
              href="/login"
              className="focus-ring mb-8 inline-flex items-center gap-2 rounded-full text-[12px] font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Back to sign in
            </Link>

            <p className="eyebrow mb-3">New workspace</p>
            <h1 className="display-title text-[2.6rem] sm:text-[3rem]">Set up your operation.</h1>
            <p className="mt-3 text-[13.5px] leading-relaxed text-ink-secondary">
              Create the workspace, invite your team, and connect the policy that governs
              consequential actions.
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

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="name">Your name</Label>
                  <div className="relative">
                    <UserRound
                      className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-tertiary"
                      aria-hidden="true"
                    />
                    <Input
                      id="name"
                      autoComplete="name"
                      placeholder="Aditya Patkar"
                      className="pl-10"
                      {...form.register('name')}
                      aria-invalid={Boolean(form.formState.errors.name)}
                    />
                  </div>
                  <FieldError>{form.formState.errors.name?.message}</FieldError>
                </div>
                <div>
                  <Label htmlFor="organizationName">Workspace name</Label>
                  <div className="relative">
                    <Building2
                      className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-tertiary"
                      aria-hidden="true"
                    />
                    <Input
                      id="organizationName"
                      autoComplete="organization"
                      placeholder="Narmada Home & Living"
                      className="pl-10"
                      {...form.register('organizationName')}
                      aria-invalid={Boolean(form.formState.errors.organizationName)}
                    />
                  </div>
                  <FieldError>{form.formState.errors.organizationName?.message}</FieldError>
                </div>
              </div>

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
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <LockKeyhole
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-tertiary"
                    aria-hidden="true"
                  />
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 10 characters"
                    className="pl-10"
                    {...form.register('password')}
                    aria-invalid={Boolean(form.formState.errors.password)}
                  />
                </div>
                <FieldHint>Use 10+ characters with uppercase, lowercase and a number.</FieldHint>
                <FieldError>{form.formState.errors.password?.message}</FieldError>
              </div>

              <div>
                <Label htmlFor="organizationSlug">Workspace URL (optional)</Label>
                <div className="flex items-center rounded-control border border-border bg-surface-raised focus-within:border-ink">
                  <span className="pl-3.5 font-mono text-[11px] text-ink-tertiary">
                    virtuaops.app/
                  </span>
                  <Input
                    id="organizationSlug"
                    placeholder="narmada-home-living"
                    className="border-0 bg-transparent pl-1 focus-visible:outline-none"
                    {...form.register('organizationSlug')}
                    aria-invalid={Boolean(form.formState.errors.organizationSlug)}
                  />
                </div>
                <FieldError>{form.formState.errors.organizationSlug?.message}</FieldError>
              </div>

              <Button
                type="submit"
                size="lg"
                className="mt-2 w-full"
                loading={form.formState.isSubmitting}
              >
                Create workspace
                <ArrowRight aria-hidden="true" />
              </Button>
            </form>

            <p className="mt-6 text-center text-[11.5px] leading-relaxed text-ink-tertiary">
              By creating a workspace you agree to keep customer data inside your organization and
              review every consequential AI recommendation before it executes.
            </p>
          </div>
        </section>

        <section className="ink-panel relative hidden flex-col justify-between overflow-hidden p-10 lg:flex xl:p-12">
          <div
            className="pointer-events-none absolute -top-16 -right-28 size-[360px] rounded-full border border-white/10"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-10 left-8 size-56 rounded-full bg-sage/15 blur-2xl"
            aria-hidden="true"
          />
          <div className="relative flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-rail-ink font-mono text-sm font-semibold text-rail">
              V.
            </span>
            <span className="text-[14px] font-semibold text-rail-ink">VirtuaOps</span>
          </div>

          <div className="relative">
            <p className="font-mono text-[10px] tracking-[0.16em] text-signal uppercase">
              What you get
            </p>
            <ul className="mt-6 space-y-5">
              {[
                {
                  title: 'A ticket workspace built for evidence',
                  body: 'Policy retrieval, order context, shipment events and the exact proposed action on one surface.',
                },
                {
                  title: 'Approvals with real consequences',
                  body: 'Named reviewers, risk levels, expiry and a full audit trail for every refund or reshipment.',
                },
                {
                  title: 'Durable AI runs',
                  body: 'Every investigation step is checkpointed. Retries pick up with the same evidence trail.',
                },
              ].map((item, index) => (
                <li key={item.title} className="flex gap-4">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-white/15 font-mono text-[10px] text-signal">
                    0{index + 1}
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-rail-ink">{item.title}</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-rail-ink/45">
                      {item.body}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative rounded-2xl border border-white/10 bg-white/[0.045] p-4">
            <p className="text-[11.5px] leading-relaxed text-rail-ink/60">
              “The recommendation can be wrong. The record of why it was made should not be.”
            </p>
            <p className="mt-3 font-mono text-[9.5px] tracking-[0.12em] text-rail-ink/35 uppercase">
              VirtuaOps operating principle
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
