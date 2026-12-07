'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Copy, Globe2, Plug, ShieldCheck, Sparkles, Unplug } from 'lucide-react';
import { toast } from 'sonner';
import { updateOrganizationSchema } from '@virtuaops/validation';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatDate, formatRelative } from '@/lib/format';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Integration, OrganizationDetail } from '@/lib/types';
import { PageHeader, SectionHeading } from '@/components/ui/page-header';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldError, FieldHint, Input, Label, Select } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const PROVIDER_LABELS: Record<string, string> = {
  SHOPIFY: 'Shopify',
  SLACK: 'Slack',
  ZENDESK: 'Zendesk',
  WEBHOOK: 'Webhook',
  S3: 'Object storage',
};

function integrationValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object' && value !== null) return JSON.stringify(value);
  return String(value);
}

export default function SettingsPage() {
  const { organizationId, organization, can, refetch } = useWorkspace();
  const queryClient = useQueryClient();
  const canManage = can('organization:manage');
  const canManageIntegrations = can('integrations:manage');

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [supportEmail, setSupportEmail] = useState('');
  const [businessHours, setBusinessHours] = useState('');
  const [thresholdDollars, setThresholdDollars] = useState('0');
  const [aiEnabled, setAiEnabled] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [integrationToDisconnect, setIntegrationToDisconnect] = useState<Integration | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!organization) return;
    setName(organization.name);
    setTimezone(organization.timezone);
    setSupportEmail(
      typeof organization.settings.supportEmail === 'string'
        ? organization.settings.supportEmail
        : '',
    );
    setBusinessHours(
      typeof organization.settings.businessHours === 'string'
        ? organization.settings.businessHours
        : '',
    );
    setThresholdDollars(
      typeof organization.settings.approvalThresholdCents === 'number'
        ? String(organization.settings.approvalThresholdCents / 100)
        : '0',
    );
    setAiEnabled(organization.settings.aiInvestigationEnabled !== false);
  }, [organization]);

  const integrationsQuery = useQuery({
    queryKey: ['integrations', organizationId],
    queryFn: () => api.getData<Integration[]>(organizationPath(organizationId, '/integrations')),
    enabled: Boolean(organizationId) && can('integrations:read'),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api.patchData<OrganizationDetail>(organizationPath(organizationId), payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization', organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      refetch();
      toast.success('Workspace settings saved');
    },
    onError: (error) => setServerError(errorMessage(error)),
  });

  const integrationMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'CONNECTED' | 'DISCONNECTED' }) =>
      api.patchData<Integration>(organizationPath(organizationId, `/integrations/${id}`), {
        status,
      }),
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['integrations', organizationId] });
      toast.success(
        variables.status === 'CONNECTED' ? 'Integration connected' : 'Integration disconnected',
      );
      setIntegrationToDisconnect(null);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopied(null), 2_000);
    } catch {
      toast.error('Could not copy automatically');
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError('');
    const threshold = Number(thresholdDollars);
    const payload = {
      name: name.trim(),
      timezone,
      settings: {
        supportEmail: supportEmail.trim() || undefined,
        businessHours: businessHours.trim() || undefined,
        approvalThresholdCents: Number.isFinite(threshold)
          ? Math.round(Math.max(0, threshold) * 100)
          : 0,
        aiInvestigationEnabled: aiEnabled,
      },
    };
    const parsed = updateOrganizationSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    saveMutation.mutate(parsed.data);
  }

  if (!organization) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 rounded-panel" />
        <Skeleton className="h-72 rounded-panel" />
      </div>
    );
  }

  const integrations = integrationsQuery.data ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Workspace settings"
        title="How this operation runs."
        description="Organization identity, support policy and the connections VirtuaOps records. Only admins can change these values; every change is written to the audit log."
      />

      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)]">
        <form onSubmit={onSubmit} className="card p-5 lg:p-6" noValidate>
          <SectionHeading
            title="Organization"
            description="Visible across the workspace and to every signed-in member."
          />

          {serverError ? (
            <div
              role="alert"
              className="mt-4 rounded-control border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] text-danger"
            >
              {serverError}
            </div>
          ) : null}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="settings-name">Organization name</Label>
              <Input
                id="settings-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={!canManage}
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError>{errors.name}</FieldError>
            </div>
            <div>
              <Label htmlFor="settings-timezone">Timezone</Label>
              <Select
                id="settings-timezone"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                disabled={!canManage}
                className="h-11 w-full"
              >
                {[timezone, ...TIMEZONES]
                  .filter((value, index, list) => list.indexOf(value) === index)
                  .map((value) => (
                    <option key={value} value={value}>
                      {value.replaceAll('_', ' ')}
                    </option>
                  ))}
              </Select>
              <FieldHint>Used for reporting windows and business hours.</FieldHint>
            </div>
            <div>
              <Label htmlFor="settings-support-email">Support email</Label>
              <Input
                id="settings-support-email"
                type="email"
                value={supportEmail}
                onChange={(event) => setSupportEmail(event.target.value)}
                disabled={!canManage}
                placeholder="support@company.com"
                aria-invalid={Boolean(errors['settings.supportEmail'])}
              />
              <FieldError>{errors['settings.supportEmail']}</FieldError>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="settings-hours">Business hours</Label>
              <Input
                id="settings-hours"
                value={businessHours}
                onChange={(event) => setBusinessHours(event.target.value)}
                disabled={!canManage}
                placeholder="Mon–Fri, 9:00–18:00 ET"
                aria-invalid={Boolean(errors['settings.businessHours'])}
              />
              <FieldError>{errors['settings.businessHours']}</FieldError>
            </div>
          </div>

          <div className="mt-6 border-t border-border pt-5">
            <SectionHeading
              title="Policy and automation"
              description="These values shape how investigations reason about consequential actions."
            />
            <div className="mt-4 space-y-4">
              <div className="flex items-start justify-between gap-4 rounded-card border border-border bg-surface-raised p-3.5">
                <div>
                  <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                    <Sparkles className="size-3.5 text-ink-tertiary" aria-hidden="true" />
                    Automatic investigations
                  </p>
                  <p className="mt-1 max-w-md text-[11px] leading-relaxed text-ink-secondary">
                    When enabled, new tickets queue a durable AI investigation. Manual runs still
                    require the <span className="font-mono text-[10px]">ai:run</span> permission.
                  </p>
                </div>
                <Switch
                  checked={aiEnabled}
                  disabled={!canManage}
                  onCheckedChange={setAiEnabled}
                  aria-label="Enable automatic AI investigations"
                />
              </div>

              <div>
                <Label htmlFor="settings-threshold">Approval threshold (USD)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-[12px] text-ink-tertiary">
                    $
                  </span>
                  <Input
                    id="settings-threshold"
                    type="number"
                    min={0}
                    step={50}
                    value={thresholdDollars}
                    onChange={(event) => setThresholdDollars(event.target.value)}
                    disabled={!canManage}
                    className="pl-6 font-mono"
                    aria-invalid={Boolean(errors['settings.approvalThresholdCents'])}
                  />
                </div>
                <FieldHint>
                  Investigations cite this amount as the policy line for refunds and reshipments.
                  Consequential proposals still require an explicit human decision.
                </FieldHint>
                <FieldError>{errors['settings.approvalThresholdCents']}</FieldError>
              </div>
            </div>
          </div>

          {canManage ? (
            <div className="mt-6 flex justify-end border-t border-border pt-4">
              <Button type="submit" loading={saveMutation.isPending}>
                <Check aria-hidden="true" />
                Save settings
              </Button>
            </div>
          ) : (
            <p className="mt-6 rounded-xl bg-surface-inset/60 px-3 py-2.5 text-[10.5px] text-ink-tertiary">
              Your role can view these settings but not change them. Ask an admin for updates.
            </p>
          )}
        </form>

        <div className="space-y-3">
          <section className="ink-panel rounded-panel p-5">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[9px] tracking-[0.14em] text-rail-ink/40 uppercase">
                Workspace identity
              </p>
              <Building2 className="size-4 text-signal" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[16px] font-semibold tracking-[-0.02em] text-rail-ink">
              {organization.name}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-rail-ink/40">
              {organization.slug} · {organization.plan} plan
            </p>

            <dl className="mt-4 space-y-2 border-t border-white/10 pt-3 text-[10.5px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-rail-ink/40">Organization ID</dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => void copyValue(organization.id, 'Organization ID')}
                    className="focus-ring inline-flex items-center gap-1 rounded-sm font-mono text-rail-ink/70 transition-colors hover:text-rail-ink"
                  >
                    {organization.id.slice(-10)}
                    {copied === 'Organization ID' ? (
                      <Check className="size-2.5" aria-hidden="true" />
                    ) : (
                      <Copy className="size-2.5" aria-hidden="true" />
                    )}
                  </button>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-rail-ink/40">URL slug</dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => void copyValue(organization.slug, 'Slug')}
                    className="focus-ring inline-flex items-center gap-1 rounded-sm font-mono text-rail-ink/70 transition-colors hover:text-rail-ink"
                  >
                    {organization.slug}
                    {copied === 'Slug' ? (
                      <Check className="size-2.5" aria-hidden="true" />
                    ) : (
                      <Copy className="size-2.5" aria-hidden="true" />
                    )}
                  </button>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-rail-ink/40">Created</dt>
                <dd className="text-rail-ink/70">{formatDate(organization.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-rail-ink/40">Your access</dt>
                <dd className="text-rail-ink/70">{organization.role}</dd>
              </div>
            </dl>
          </section>

          <section className="panel p-5">
            <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
              <ShieldCheck className="size-3.5 text-ink-tertiary" aria-hidden="true" />
              Data boundary
            </h3>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-secondary">
              PostgreSQL stores every record with an organization key, and API access is checked
              against your membership on every request. AI runs persist only validated outputs, tool
              calls and checkpoints — never hidden reasoning traces.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="neutral" dot={false}>
                Tenant scoped
              </Badge>
              <Badge tone="neutral" dot={false}>
                Audit logged
              </Badge>
              <Badge tone="neutral" dot={false}>
                Human approvals
              </Badge>
            </div>
          </section>
        </div>
      </div>

      <section className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Plug className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            <h2 className="text-[12.5px] font-semibold text-ink">Integrations</h2>
          </div>
          <p className="text-[10px] text-ink-tertiary">
            Recorded configuration only — no external provider is contacted in this environment.
          </p>
        </div>

        {integrationsQuery.isLoading ? (
          <div className="grid gap-3 p-4 md:grid-cols-2">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-32 rounded-card" />
            ))}
          </div>
        ) : integrationsQuery.isError ? (
          <div className="p-4">
            <ErrorState
              error={integrationsQuery.error}
              title="Integrations could not load"
              onRetry={() => void integrationsQuery.refetch()}
            />
          </div>
        ) : integrations.length === 0 ? (
          <p className="px-4 py-6 text-center text-[11.5px] text-ink-secondary">
            No integration records exist for this workspace.
          </p>
        ) : (
          <div className="grid gap-3 p-4 md:grid-cols-2">
            {integrations.map((integration) => {
              const connected = integration.status === 'CONNECTED';
              const configEntries = Object.entries(integration.config).slice(0, 4);
              return (
                <article
                  key={integration.id}
                  className="flex flex-col rounded-card border border-border bg-surface-raised p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-[12.5px] font-semibold text-ink">
                          {PROVIDER_LABELS[integration.provider] ?? integration.provider}
                        </p>
                        <StatusBadge
                          meta={
                            connected
                              ? { label: 'Connected', tone: 'success' }
                              : integration.status === 'ERROR'
                                ? { label: 'Error', tone: 'danger' }
                                : { label: 'Not connected', tone: 'neutral' }
                          }
                          className="h-5 px-2 text-[9px]"
                        />
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-ink-tertiary">{integration.name}</p>
                    </div>
                    {canManageIntegrations ? (
                      <Button
                        variant={connected ? 'ghost' : 'outline'}
                        size="sm"
                        loading={
                          integrationMutation.isPending &&
                          integrationMutation.variables?.id === integration.id
                        }
                        onClick={() => {
                          if (connected) setIntegrationToDisconnect(integration);
                          else
                            integrationMutation.mutate({
                              id: integration.id,
                              status: 'CONNECTED',
                            });
                        }}
                      >
                        {connected ? (
                          <>
                            <Unplug aria-hidden="true" />
                            Disconnect
                          </>
                        ) : (
                          <>
                            <Plug aria-hidden="true" />
                            Connect
                          </>
                        )}
                      </Button>
                    ) : null}
                  </div>

                  {configEntries.length > 0 ? (
                    <dl className="mt-3 space-y-1 border-t border-border/70 pt-2.5">
                      {configEntries.map(([key, value]) => (
                        <div
                          key={key}
                          className="flex items-start justify-between gap-3 text-[10px]"
                        >
                          <dt className="shrink-0 font-mono text-ink-tertiary">
                            {key.replace(/([A-Z])/g, ' $1').toLowerCase()}
                          </dt>
                          <dd className="max-w-[70%] truncate text-right text-ink-secondary">
                            {integrationValue(value)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}

                  <p className="mt-auto pt-3 font-mono text-[9px] text-ink-tertiary">
                    {connected
                      ? `Connected by ${integration.connectedBy?.name ?? 'unknown'}${
                          integration.lastSyncedAt
                            ? ` · synced ${formatRelative(integration.lastSyncedAt)}`
                            : ''
                        }`
                      : 'No active connection'}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <p className="flex items-start gap-2 rounded-panel border border-border bg-surface/60 px-4 py-3 text-[10.5px] leading-relaxed text-ink-tertiary">
        <Globe2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        Connecting a provider here updates the workspace integration record and audit trail.
        Payment, email and carrier APIs are not wired in this build; execution of approvals is
        recorded internally and labelled as such.
      </p>

      <ConfirmDialog
        open={Boolean(integrationToDisconnect)}
        onOpenChange={(open) => {
          if (!open) setIntegrationToDisconnect(null);
        }}
        title="Disconnect this integration?"
        description={`${integrationToDisconnect?.name ?? 'This integration'} will be marked as disconnected. Stored configuration is kept so it can be reconnected later.`}
        confirmLabel="Disconnect"
        loading={integrationMutation.isPending}
        onConfirm={() => {
          if (integrationToDisconnect) {
            integrationMutation.mutate({
              id: integrationToDisconnect.id,
              status: 'DISCONNECTED',
            });
          }
        }}
      />
    </div>
  );
}
