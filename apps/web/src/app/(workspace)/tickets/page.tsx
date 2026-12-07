'use client';

import Link from 'next/link';
import { ArrowRight, Inbox, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { TicketQueue } from '@/components/tickets/ticket-queue';
import { TicketCreateDialog } from '@/components/tickets/ticket-create-dialog';

export default function TicketsPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Support queue"
        title="Every conversation, in context."
        description="Tickets carry the customer, the order, the evidence and the AI investigation together. Filter the queue or open one to work the full context."
        actions={
          <>
            <Button asChild variant="outline" size="md">
              <Link href="/approvals">
                <ShieldCheck aria-hidden="true" />
                Review approvals
              </Link>
            </Button>
            <TicketCreateDialog />
          </>
        }
      />

      <section className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em] text-ink">
              <Inbox className="size-4 text-ink-tertiary" aria-hidden="true" />
              Ticket queue
            </h2>
            <p className="mt-0.5 text-[11.5px] text-ink-secondary">
              Live queue · sorted by most recently updated
            </p>
          </div>
          <Link
            href="/ai-runs"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-medium text-ink-secondary transition-colors hover:bg-surface-inset hover:text-ink"
          >
            Open AI run ledger
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </div>
        <TicketQueue className="min-h-[560px]" />
      </section>
    </div>
  );
}
