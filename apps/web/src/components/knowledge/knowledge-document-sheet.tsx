'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { DOCUMENT_STATUS_META } from '@/lib/labels';
import { useWorkspace } from '@/providers/workspace-provider';
import type { KnowledgeDocument } from '@/lib/types';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';

interface KnowledgeDocumentDetail extends KnowledgeDocument {
  chunks: Array<{
    id: string;
    chunkIndex: number;
    content: string;
    tokenCount: number | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

export function KnowledgeDocumentSheet({
  documentId,
  open,
  onOpenChange,
}: {
  documentId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { organizationId, can } = useWorkspace();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const query = useQuery({
    queryKey: ['knowledge', organizationId, documentId],
    queryFn: () =>
      api.getData<KnowledgeDocumentDetail>(
        organizationPath(organizationId, `/knowledge/${documentId}`),
      ),
    enabled: open && Boolean(organizationId && documentId),
  });

  const retryMutation = useMutation({
    mutationFn: () =>
      api.postData(organizationPath(organizationId, `/knowledge/${documentId}/retry`)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] });
      toast.success('Ingestion queued again');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(organizationPath(organizationId, `/knowledge/${documentId}`)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] });
      toast.success('Document removed');
      setConfirmDelete(false);
      onOpenChange(false);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const document = query.data;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <SheetContent width="max-w-[620px]" className="p-0">
          <DialogTitle className="sr-only">Knowledge document detail</DialogTitle>
          <DialogDescription className="sr-only">
            Indexing status, metadata and extracted chunks for this policy document.
          </DialogDescription>
          <div className="border-b border-border px-5 py-4 sm:px-7">
            <p className="font-mono text-[9.5px] tracking-[0.12em] text-ink-tertiary uppercase">
              Knowledge document
            </p>
            <p className="mt-1 text-[13px] font-medium text-ink">Indexing and retrieval detail</p>
          </div>

          {query.isLoading ? (
            <div className="space-y-3 p-6">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : query.isError || !document ? (
            <div className="p-6">
              <p className="text-[13px] text-danger">This document could not load.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => void query.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge meta={DOCUMENT_STATUS_META[document.status]} />
                  <Badge tone="neutral" dot={false}>
                    v{document.version}
                  </Badge>
                  <span className="font-mono text-[9.5px] text-ink-tertiary">
                    {(document.sizeBytes / 1024).toFixed(0)} KB
                  </span>
                </div>
                <h2 className="mt-2 text-[20px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                  {document.title}
                </h2>
                {document.description ? (
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">
                    {document.description}
                  </p>
                ) : null}
                <p className="mt-1.5 font-mono text-[9.5px] text-ink-tertiary">
                  {document.fileName} · {document.mimeType}
                </p>
              </div>

              {document.error ? (
                <p className="rounded-card border border-danger/25 bg-danger-soft px-3.5 py-3 text-[11.5px] leading-relaxed text-danger">
                  {document.error}
                </p>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-border bg-surface-raised px-3 py-2.5">
                  <p className="font-mono text-[8.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    Chunks indexed
                  </p>
                  <p className="data-number mt-1 text-[14px]">{document.chunkCount}</p>
                </div>
                <div className="rounded-xl border border-border bg-surface-raised px-3 py-2.5">
                  <p className="font-mono text-[8.5px] tracking-[0.1em] text-ink-tertiary uppercase">
                    Processed
                  </p>
                  <p className="mt-1 truncate text-[11px]">
                    {document.processedAt ? formatDateTime(document.processedAt) : 'Not yet'}
                  </p>
                </div>
              </div>

              {can('knowledge:write') ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={retryMutation.isPending}
                    disabled={document.status === 'READY' || document.status === 'PROCESSING'}
                    onClick={() => retryMutation.mutate()}
                  >
                    <RefreshCw aria-hidden="true" />
                    Retry ingestion
                  </Button>
                  <Button variant="danger-ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                    <Trash2 aria-hidden="true" />
                    Delete document
                  </Button>
                </div>
              ) : null}

              <section>
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-ink">Extracted chunks</h3>
                  <span className="font-mono text-[9.5px] text-ink-tertiary">
                    {document.chunks.length} shown
                  </span>
                </div>
                {document.chunks.length === 0 ? (
                  <p className="mt-2 rounded-xl bg-surface-inset/60 px-3 py-3 text-[11.5px] text-ink-secondary">
                    No chunks yet. They appear after ingestion completes.
                  </p>
                ) : (
                  <ol className="mt-2 space-y-2">
                    {document.chunks.map((chunk) => (
                      <li
                        key={chunk.id}
                        className="rounded-card border border-border bg-surface-raised p-3"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="font-mono text-[9px] tracking-[0.08em] text-ink-tertiary uppercase">
                            Chunk {chunk.chunkIndex + 1}
                          </span>
                          <span className="font-mono text-[9px] text-ink-tertiary">
                            {chunk.tokenCount ?? '—'} tokens
                          </span>
                        </div>
                        <p className="line-clamp-6 text-[11px] leading-relaxed whitespace-pre-wrap text-ink-secondary">
                          {chunk.content}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}
        </SheetContent>
      </Dialog>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this document?"
        description={`“${document?.title ?? 'This document'}” and all of its extracted chunks will be removed from retrieval. This cannot be undone.`}
        confirmLabel="Delete document"
        loading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />
    </>
  );
}
