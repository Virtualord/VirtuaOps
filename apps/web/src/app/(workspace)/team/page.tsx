'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  MailPlus,
  MoreHorizontal,
  ShieldCheck,
  UserCheck,
  UserX,
  UsersRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES, canManageRole, type Role } from '@virtuaops/shared';
import { inviteMemberSchema } from '@virtuaops/validation';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatDate, formatRelative } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import { useWorkspace } from '@/providers/workspace-provider';
import type { Invitation, Membership } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Avatar } from '@/components/ui/avatar';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FieldError, Input, Label, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';

const ROLE_TONE: Record<Role, 'signal' | 'info' | 'success' | 'neutral' | 'warning'> = {
  OWNER: 'signal',
  ADMIN: 'info',
  MANAGER: 'success',
  AGENT: 'neutral',
  VIEWER: 'warning',
};

function assignableRoles(actorRole: string): Role[] {
  return ROLES.filter((role) => role !== 'OWNER' && canManageRole(actorRole as Role, role));
}

function InviteDialog({ actorRole }: { actorRole: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('AGENT');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [created, setCreated] = useState<Invitation | null>(null);
  const [copied, setCopied] = useState(false);
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();
  const roles = assignableRoles(actorRole);

  const mutation = useMutation({
    mutationFn: (payload: { email: string; role: string }) =>
      api.postData<Invitation>(organizationPath(organizationId, '/invitations'), payload),
    onSuccess: (invitation) => {
      void queryClient.invalidateQueries({ queryKey: ['invitations', organizationId] });
      setCreated(invitation);
      setErrors({});
      setServerError('');
      if (!roles.includes(role) && roles[0]) setRole(roles[0]);
    },
    onError: (error) => setServerError(errorMessage(error)),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError('');
    const parsed = inviteMemberSchema.safeParse({ email: email.trim().toLowerCase(), role });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    mutation.mutate(parsed.data);
  }

  async function copyLink() {
    if (!created?.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(created.inviteUrl);
      setCopied(true);
      toast.success('Invitation link copied');
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error('Could not copy the link. Select and copy it manually.');
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setEmail('');
          setCreated(null);
          setErrors({});
          setServerError('');
          setCopied(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="md">
          <MailPlus aria-hidden="true" />
          Invite teammate
        </Button>
      </DialogTrigger>
      <DialogContent size="md">
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Invitation ready</DialogTitle>
              <DialogDescription>
                Share this single-use link with {created.email}. It expires{' '}
                {formatDate(created.expiresAt)}. Email delivery is not connected in this
                environment, so copy the link and send it directly.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-card border border-border bg-surface-raised p-3">
              <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                Invitation link
              </p>
              <p className="mt-1.5 font-mono text-[10.5px] leading-relaxed break-all text-ink">
                {created.inviteUrl}
              </p>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Done
              </Button>
              <Button variant="outline" onClick={() => void copyLink()}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Invite a teammate</DialogTitle>
              <DialogDescription>
                They join as a member of {ROLE_LABELS[role].toLowerCase()} access. Invitations
                expire after seven days and can be revoked before acceptance.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              {serverError ? (
                <div
                  role="alert"
                  className="rounded-control border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] text-danger"
                >
                  {serverError}
                </div>
              ) : null}
              <div>
                <Label htmlFor="invite-email">Work email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setErrors((current) => ({ ...current, email: '' }));
                    setServerError('');
                  }}
                  placeholder="teammate@narmadahome.example"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                />
                <FieldError>{errors.email}</FieldError>
              </div>
              <div>
                <Label htmlFor="invite-role">Role</Label>
                <Select
                  id="invite-role"
                  value={role}
                  onChange={(event) => setRole(event.target.value as Role)}
                  className="h-11 w-full"
                >
                  {roles.map((value) => (
                    <option key={value} value={value}>
                      {ROLE_LABELS[value]} — {ROLE_DESCRIPTIONS[value]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="rounded-xl bg-surface-inset/60 px-3 py-2.5">
                <p className="font-mono text-[9px] tracking-[0.1em] text-ink-tertiary uppercase">
                  {ROLE_LABELS[role]}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
                  {ROLE_DESCRIPTIONS[role]}
                </p>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={mutation.isPending}>
                  <MailPlus aria-hidden="true" />
                  Create invitation
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function TeamPage() {
  const { organizationId, role: actorRole, can } = useWorkspace();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [invitationToRevoke, setInvitationToRevoke] = useState<Invitation | null>(null);
  const canManage = can('team:manage');
  const currentUserId = session?.user.id;

  const membersQuery = useQuery({
    queryKey: ['members', organizationId],
    queryFn: () => api.getData<Membership[]>(organizationPath(organizationId, '/members')),
    enabled: Boolean(organizationId),
  });

  const invitationsQuery = useQuery({
    queryKey: ['invitations', organizationId],
    queryFn: () => api.getData<Invitation[]>(organizationPath(organizationId, '/invitations')),
    enabled: Boolean(organizationId) && canManage,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      membershipId,
      payload,
    }: {
      membershipId: string;
      payload: Record<string, string>;
    }) =>
      api.patchData<Membership>(
        organizationPath(organizationId, `/members/${membershipId}`),
        payload,
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members', organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('Team access updated');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) =>
      api.delete(organizationPath(organizationId, `/invitations/${invitationId}`)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['invitations', organizationId] });
      toast.success('Invitation revoked');
      setInvitationToRevoke(null);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];
  const activeCount = members.filter((member) => member.status === 'ACTIVE').length;
  const privilegedCount = members.filter(
    (member) => member.role === 'OWNER' || member.role === 'ADMIN',
  ).length;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Workspace access"
        title="The people who run the operation."
        description="Membership is scoped to this organization. Roles decide who can assign work, approve consequential actions, manage knowledge and change settings."
        actions={canManage ? <InviteDialog actorRole={actorRole} /> : null}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Members', value: members.length, detail: `${activeCount} active` },
          { label: 'Privileged', value: privilegedCount, detail: 'Owner or admin' },
          {
            label: 'Pending invites',
            value: canManage ? invitations.length : '—',
            detail: canManage ? 'Waiting to accept' : 'Manager access required',
          },
          {
            label: 'Your role',
            value: ROLE_LABELS[actorRole as Role] ?? actorRole,
            detail: canManage ? 'Can manage team access' : 'Read-only team view',
          },
        ].map((metric) => (
          <div key={metric.label} className="panel p-4">
            <p className="font-mono text-[8.5px] tracking-[0.12em] text-ink-tertiary uppercase">
              {metric.label}
            </p>
            <p className="data-number mt-1.5 text-[19px] leading-none font-medium">
              {metric.value}
            </p>
            <p className="mt-1.5 text-[10px] text-ink-tertiary">{metric.detail}</p>
          </div>
        ))}
      </div>

      <section className="card overflow-hidden p-0">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <UsersRound className="size-3.5 text-ink-tertiary" aria-hidden="true" />
            <h2 className="text-[12.5px] font-semibold text-ink">Members</h2>
          </div>
          <span className="font-mono text-[9.5px] text-ink-tertiary">{members.length} total</span>
        </div>

        {membersQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-14 w-full" />
            ))}
          </div>
        ) : membersQuery.isError ? (
          <div className="p-4">
            <ErrorState
              error={membersQuery.error}
              title="Team members could not load"
              onRetry={() => void membersQuery.refetch()}
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border md:hidden">
              {members.map((member) => {
                const isSelf = member.user.id === currentUserId;
                const editable =
                  canManage &&
                  !isSelf &&
                  member.role !== 'OWNER' &&
                  canManageRole(actorRole as Role, member.role as Role);
                return (
                  <li key={member.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar name={member.user.name} size="sm" />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-[12px] font-medium text-ink">
                            {member.user.name}
                            {isSelf ? (
                              <span className="rounded-full bg-surface-inset px-1.5 py-0.5 font-mono text-[8px] tracking-[0.06em] text-ink-tertiary uppercase">
                                You
                              </span>
                            ) : null}
                          </p>
                          <p className="truncate text-[10px] text-ink-tertiary">
                            {member.user.email}
                          </p>
                          {member.title ? (
                            <p className="truncate text-[10px] text-ink-tertiary">{member.title}</p>
                          ) : null}
                        </div>
                      </div>
                      <StatusBadge
                        meta={
                          member.status === 'ACTIVE'
                            ? { label: 'Active', tone: 'success' }
                            : { label: 'Suspended', tone: 'danger' }
                        }
                        className="h-5 shrink-0 px-2 text-[9px]"
                      />
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      {editable ? (
                        <label className="block">
                          <span className="sr-only">Role for {member.user.name}</span>
                          <Select
                            value={member.role}
                            disabled={updateMutation.isPending}
                            onChange={(event) =>
                              updateMutation.mutate({
                                membershipId: member.id,
                                payload: { role: event.target.value },
                              })
                            }
                            className="h-8 min-w-32 text-[11px]"
                          >
                            {[member.role, ...assignableRoles(actorRole)]
                              .filter((value, index, list) => list.indexOf(value) === index)
                              .map((value) => (
                                <option key={value} value={value}>
                                  {ROLE_LABELS[value as Role]}
                                </option>
                              ))}
                          </Select>
                        </label>
                      ) : (
                        <Badge tone={ROLE_TONE[member.role as Role] ?? 'neutral'}>
                          {ROLE_LABELS[member.role as Role] ?? member.role}
                        </Badge>
                      )}
                      <span className="font-mono text-[9px] text-ink-tertiary">
                        {member.user.lastLoginAt
                          ? formatRelative(member.user.lastLoginAt)
                          : 'Never'}
                      </span>
                      {editable ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Manage access for ${member.user.name}`}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuLabel>Access for {member.user.name}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() =>
                                updateMutation.mutate({
                                  membershipId: member.id,
                                  payload: {
                                    status: member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                                  },
                                })
                              }
                            >
                              {member.status === 'ACTIVE' ? (
                                <>
                                  <UserX aria-hidden="true" />
                                  Suspend access
                                </>
                              ) : (
                                <>
                                  <UserCheck aria-hidden="true" />
                                  Restore access
                                </>
                              )}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left">
                <thead className="bg-surface-inset/45">
                  <tr className="text-[9.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    <th className="px-4 py-2.5 font-medium">Person</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 font-medium">Joined</th>
                    <th className="px-3 py-2.5 font-medium">Last seen</th>
                    <th className="px-4 py-2.5 text-right font-medium">Access</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => {
                    const isSelf = member.user.id === currentUserId;
                    const editable =
                      canManage &&
                      !isSelf &&
                      member.role !== 'OWNER' &&
                      canManageRole(actorRole as Role, member.role as Role);
                    return (
                      <tr key={member.id}>
                        <td className="border-t border-border px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={member.user.name} size="sm" />
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate text-[12px] font-medium text-ink">
                                {member.user.name}
                                {isSelf ? (
                                  <span className="rounded-full bg-surface-inset px-1.5 py-0.5 font-mono text-[8px] tracking-[0.06em] text-ink-tertiary uppercase">
                                    You
                                  </span>
                                ) : null}
                              </p>
                              <p className="truncate text-[10px] text-ink-tertiary">
                                {member.user.email}
                                {member.title ? ` · ${member.title}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          {editable ? (
                            <label className="block">
                              <span className="sr-only">Role for {member.user.name}</span>
                              <Select
                                value={member.role}
                                disabled={updateMutation.isPending}
                                onChange={(event) =>
                                  updateMutation.mutate({
                                    membershipId: member.id,
                                    payload: { role: event.target.value },
                                  })
                                }
                                className="h-8 min-w-32 text-[11px]"
                              >
                                {[member.role, ...assignableRoles(actorRole)]
                                  .filter((value, index, list) => list.indexOf(value) === index)
                                  .map((value) => (
                                    <option key={value} value={value}>
                                      {ROLE_LABELS[value as Role]}
                                    </option>
                                  ))}
                              </Select>
                            </label>
                          ) : (
                            <Badge tone={ROLE_TONE[member.role as Role] ?? 'neutral'}>
                              {ROLE_LABELS[member.role as Role] ?? member.role}
                            </Badge>
                          )}
                        </td>
                        <td className="border-t border-border px-3 py-3">
                          <StatusBadge
                            meta={
                              member.status === 'ACTIVE'
                                ? { label: 'Active', tone: 'success' }
                                : { label: 'Suspended', tone: 'danger' }
                            }
                          />
                        </td>
                        <td className="border-t border-border px-3 py-3 font-mono text-[10px] text-ink-tertiary">
                          {formatDate(member.createdAt)}
                        </td>
                        <td className="border-t border-border px-3 py-3 font-mono text-[10px] text-ink-tertiary">
                          {member.user.lastLoginAt
                            ? formatRelative(member.user.lastLoginAt)
                            : 'Never'}
                        </td>
                        <td className="border-t border-border px-4 py-3 text-right">
                          {editable ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Manage access for ${member.user.name}`}
                                >
                                  <MoreHorizontal aria-hidden="true" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52">
                                <DropdownMenuLabel>Access for {member.user.name}</DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() =>
                                    updateMutation.mutate({
                                      membershipId: member.id,
                                      payload: {
                                        status: member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                                      },
                                    })
                                  }
                                >
                                  {member.status === 'ACTIVE' ? (
                                    <>
                                      <UserX aria-hidden="true" />
                                      Suspend access
                                    </>
                                  ) : (
                                    <>
                                      <UserCheck aria-hidden="true" />
                                      Restore access
                                    </>
                                  )}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : (
                            <ShieldCheck
                              className="ml-auto size-3.5 text-ink-tertiary/60"
                              aria-label="Managed at a higher access level"
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {canManage ? (
        <section className="card overflow-hidden p-0">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <MailPlus className="size-3.5 text-ink-tertiary" aria-hidden="true" />
              <h2 className="text-[12.5px] font-semibold text-ink">Pending invitations</h2>
            </div>
            <span className="font-mono text-[9.5px] text-ink-tertiary">
              {invitations.length} waiting
            </span>
          </div>

          {invitationsQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1].map((item) => (
                <Skeleton key={item} className="h-12 w-full" />
              ))}
            </div>
          ) : invitationsQuery.isError ? (
            <div className="p-4">
              <ErrorState
                error={invitationsQuery.error}
                title="Invitations could not load"
                onRetry={() => void invitationsQuery.refetch()}
              />
            </div>
          ) : invitations.length === 0 ? (
            <p className="px-4 py-6 text-center text-[11.5px] text-ink-secondary">
              No pending invitations. Invite a teammate to give them scoped access to this
              workspace.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium text-ink">{invitation.email}</p>
                    <p className="mt-0.5 text-[10px] text-ink-tertiary">
                      {ROLE_LABELS[invitation.role as Role] ?? invitation.role}
                      {invitation.invitedBy ? ` · invited by ${invitation.invitedBy.name}` : ''}
                      {' · '}expires {formatDate(invitation.expiresAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="warning" dot={false}>
                      Pending
                    </Badge>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setInvitationToRevoke(invitation)}
                    >
                      Revoke
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="border-t border-border bg-surface-inset/40 px-4 py-2.5 text-[10px] leading-relaxed text-ink-tertiary">
            Email delivery is not connected in this environment. Invitation links are shown once
            when created and must be shared directly.
          </p>
        </section>
      ) : null}

      <ConfirmDialog
        open={Boolean(invitationToRevoke)}
        onOpenChange={(open) => {
          if (!open) setInvitationToRevoke(null);
        }}
        title="Revoke this invitation?"
        description={`${invitationToRevoke?.email ?? 'This invitation'} will no longer be able to join with the shared link. You can invite them again later.`}
        confirmLabel="Revoke invitation"
        loading={revokeMutation.isPending}
        onConfirm={() => {
          if (invitationToRevoke) revokeMutation.mutate(invitationToRevoke.id);
        }}
      />
    </div>
  );
}
