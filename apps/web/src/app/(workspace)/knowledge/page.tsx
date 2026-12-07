'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FileText, Search, Sparkles } from 'lucide-react';
import { api, organizationPath } from '@/lib/api';
import { formatRelative } from '@/lib/format';
import { DOCUMENT_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { KnowledgeDocument, KnowledgeSearchResult } from '@/lib/types';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/shared/error-state';
import { FilterTabs } from '@/components/shared/filter-tabs';
import { Pager } from '@/components/shared/pager';
import { KnowledgeUploadDialog } from '@/components/knowledge/knowledge-upload-dialog';
import { KnowledgeDocumentSheet } from '@/components/knowledge/knowledge-document-sheet';

const DOCUMENT_TABS = [
  { value: '', label: 'All' },
  { value: 'READY', label: 'Ready' },
  { value: 'PROCESSING', label: 'Indexing' },
  { value: 'UPLOADED', label: 'Queued' },
  { value: 'FAILED', label: 'Failed' },
];

export default function KnowledgePage() {
  const { organizationId, can } = useWorkspace();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [semanticInput, setSemanticInput] = useState('');
  const [semanticQuery, setSemanticQuery] = useState('');

  const documentsQuery = useQuery({
    queryKey: ['knowledge', organizationId, { status, search, page }],
    queryFn: () =>
      api.getList<KnowledgeDocument>(organizationPath(organizationId, '/knowledge'), {
        status: status || undefined,
        search: search || undefined,
        page,
        limit: 20,
        sort: 'updatedAt',
        order: 'desc',
      }),
    enabled: Boolean(organizationId),
    refetchInterval: (query) => {
      const items = query.state.data?.data ?? [];
      return items.some(
        (document) => document.status === 'UPLOADED' || document.status === 'PROCESSING',
      )
        ? 4_000
        : false;
    },
  });

  const semanticSearch = useQuery({
    queryKey: ['knowledge', 'search', organizationId, semanticQuery],
    queryFn: () =>
      api.getData<KnowledgeSearchResult[]>(organizationPath(organizationId, '/knowledge/search'), {
        q: semanticQuery,
        limit: 6,
      }),
    enabled: Boolean(organizationId && semanticQuery.length >= 2),
    retry: false,
  });

  const documents = documentsQuery.data?.data ?? [];

  function onSemanticSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSemanticQuery(semanticInput.trim());
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Retrieval"
        title="Policy the AI can cite."
        description="Upload the policies, playbooks and product guidance behind your decisions. Every retrieval is tenant-scoped and every chunk is inspectable."
        actions={can('knowledge:write') ? <KnowledgeUploadDialog /> : null}
      />

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,1fr)]">
        <section className="card overflow-hidden p-0">
          <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
            <FilterTabs
              options={DOCUMENT_TABS}
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
              label="Document status"
            />
            <div className="relative w-full lg:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-tertiary"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search documents…"
                aria-label="Search documents"
                className="h-9 pl-9 text-[12px]"
              />
            </div>
          </div>

          {documentsQuery.isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-16 w-full" />
              ))}
            </div>
          ) : documentsQuery.isError ? (
            <div className="p-4">
              <ErrorState
                error={documentsQuery.error}
                title="Knowledge could not load"
                onRetry={() => void documentsQuery.refetch()}
              />
            </div>
          ) : documents.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<BookOpen aria-hidden="true" />}
                title={status || search ? 'No documents match' : 'No policy documents yet'}
                description={
                  status || search
                    ? 'Clear the search or choose another indexing status.'
                    : 'Add your refund, returns and delivery policies so investigations can cite the rules that apply.'
                }
                action={
                  can('knowledge:write') && !status && !search ? (
                    <KnowledgeUploadDialog />
                  ) : undefined
                }
                className="min-h-56"
              />
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {documents.map((document) => (
                  <li key={document.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(document.id)}
                      className="focus-ring group flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-inset/60"
                    >
                      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-surface-inset text-ink-secondary">
                        <FileText className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[12.5px] font-medium text-ink group-hover:underline">
                            {document.title}
                          </span>
                          <StatusBadge
                            meta={DOCUMENT_STATUS_META[document.status]}
                            className="h-5 px-2 text-[9px]"
                          />
                        </span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-ink-tertiary">
                          {document.fileName} · {document.chunkCount} chunks ·{' '}
                          {document.uploadedBy?.name ?? 'Unknown uploader'}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-mono text-[9px] text-ink-tertiary">
                          {formatRelative(document.updatedAt)}
                        </span>
                        <span className="mt-0.5 block font-mono text-[9px] text-ink-tertiary">
                          v{document.version}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager meta={documentsQuery.data?.meta} onPageChange={setPage} label="documents" />
            </>
          )}
        </section>

        <section className="ink-panel flex flex-col rounded-panel p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[9px] tracking-[0.14em] text-rail-ink/40 uppercase">
                Semantic retrieval
              </p>
              <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.02em] text-rail-ink">
                Ask the policy library.
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-rail-ink/45">
                Vector search across ready documents in this organization only.
              </p>
            </div>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-signal text-signal-ink">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
          </div>

          <form onSubmit={onSemanticSubmit} className="mt-4 flex gap-2">
            <Input
              value={semanticInput}
              onChange={(event) => setSemanticInput(event.target.value)}
              placeholder="How long do customers have to return an item?"
              className="h-10 border-white/15 bg-white/[0.07] text-[12px] text-rail-ink placeholder:text-rail-ink/35 focus-visible:border-signal"
              aria-label="Search policy knowledge"
            />
            <Button
              type="submit"
              size="sm"
              variant="signal"
              disabled={semanticInput.trim().length < 2}
              className="shrink-0"
            >
              Search
            </Button>
          </form>

          <div className="mt-4 flex-1 space-y-2">
            {!semanticQuery ? (
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-[11px] leading-relaxed text-rail-ink/45">
                Try “refund within 30 days” or “damaged item replacement”. Results include the
                source document, chunk and similarity score.
              </div>
            ) : semanticSearch.isLoading ? (
              <div className="space-y-2">
                <div className="h-16 animate-pulse rounded-xl bg-white/[0.06]" />
                <div className="h-16 animate-pulse rounded-xl bg-white/[0.06]" />
              </div>
            ) : semanticSearch.isError ? (
              <div className="rounded-xl border border-danger/30 bg-danger/15 px-3 py-3 text-[11px] leading-relaxed text-rail-ink/70">
                Semantic search is unavailable right now. Check the AI provider configuration or try
                again later; document management still works.
              </div>
            ) : (semanticSearch.data ?? []).length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-[11px] leading-relaxed text-rail-ink/45">
                No matching chunks. Index a document that covers this policy area.
              </div>
            ) : (
              (semanticSearch.data ?? []).map((result) => (
                <button
                  key={result.id}
                  type="button"
                  onClick={() => setSelectedId(result.documentId)}
                  className="focus-ring block w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.08]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11.5px] font-medium text-rail-ink">
                      {result.title}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-signal">
                      {(result.score * 100).toFixed(0)}%
                    </span>
                  </span>
                  <span className="mt-1 line-clamp-3 block text-[10.5px] leading-relaxed text-rail-ink/50">
                    {result.excerpt}
                  </span>
                  <span className="mt-1 block font-mono text-[8.5px] tracking-[0.08em] text-rail-ink/30 uppercase">
                    Chunk {result.chunkIndex + 1}
                  </span>
                </button>
              ))
            )}
          </div>

          <p className="mt-4 border-t border-white/10 pt-3 text-[9.5px] leading-relaxed text-rail-ink/30">
            Embeddings are stored in PostgreSQL with pgvector. Retrieval never crosses organization
            boundaries.
          </p>
        </section>
      </div>

      <KnowledgeDocumentSheet
        documentId={selectedId}
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      />
    </div>
  );
}
