'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage, organizationPath } from '@/lib/api';
import { useWorkspace } from '@/providers/workspace-provider';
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
import { FieldError, Input, Label, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/cn';

type Mode = 'file' | 'text';

export function KnowledgeUploadDialog() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('file');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const { organizationId } = useWorkspace();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async () => {
      if (mode === 'file') {
        if (!file) throw new Error('Choose a PDF, Markdown or text file');
        const formData = new FormData();
        formData.append('title', title.trim());
        if (description.trim()) formData.append('description', description.trim());
        formData.append('file', file);
        return api.upload(organizationPath(organizationId, '/knowledge'), formData);
      }
      return api.postData(organizationPath(organizationId, '/knowledge'), {
        title: title.trim(),
        description: description.trim() || undefined,
        content: content.trim(),
        mimeType: 'text/markdown',
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] });
      toast.success('Document added', {
        description: 'Indexing is queued. The document becomes searchable when it is ready.',
      });
      setOpen(false);
      setTitle('');
      setDescription('');
      setContent('');
      setFile(null);
      setError('');
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (title.trim().length < 2) {
      setError('Add a title for the document.');
      return;
    }
    if (mode === 'text' && content.trim().length < 20) {
      setError('Add at least 20 characters of policy content.');
      return;
    }
    if (mode === 'file' && !file) {
      setError('Choose a PDF, Markdown or text file.');
      return;
    }
    if (file && file.size > 10 * 1024 * 1024) {
      setError('Documents must be 10 MB or smaller.');
      return;
    }
    mutation.mutate();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError('');
      }}
    >
      <DialogTrigger asChild>
        <Button size="md">
          <Upload aria-hidden="true" />
          Add document
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Add policy knowledge</DialogTitle>
          <DialogDescription>
            Upload a PDF, Markdown or text file, or paste policy content directly. Ingestion is
            durable: failures can be retried without re-uploading.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-inset p-1">
            {(['file', 'text'] as Mode[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                aria-pressed={mode === option}
                className={cn(
                  'focus-ring h-8 rounded-full text-[11.5px] font-medium transition-colors',
                  mode === option ? 'bg-ink text-surface' : 'text-ink-secondary hover:text-ink',
                )}
              >
                {option === 'file' ? 'Upload a file' : 'Paste text'}
              </button>
            ))}
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-control border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] text-danger"
            >
              {error}
            </div>
          ) : null}

          <div>
            <Label htmlFor="knowledge-title">Title</Label>
            <Input
              id="knowledge-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Returns and refunds policy"
            />
            <FieldError>
              {title.length > 0 && title.trim().length < 2 ? 'Title is too short' : ''}
            </FieldError>
          </div>

          <div>
            <Label htmlFor="knowledge-description">Description (optional)</Label>
            <Input
              id="knowledge-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What this document covers and when it applies"
            />
          </div>

          {mode === 'file' ? (
            <div>
              <Label htmlFor="knowledge-file">File</Label>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="focus-ring flex w-full flex-col items-center justify-center rounded-control border border-dashed border-border-strong bg-surface-raised px-4 py-8 text-center transition-colors hover:border-ink"
              >
                <FileText className="mb-2 size-5 text-ink-tertiary" aria-hidden="true" />
                <span className="text-[12.5px] font-medium text-ink">
                  {file ? file.name : 'Choose a PDF, Markdown or text file'}
                </span>
                <span className="mt-0.5 text-[10.5px] text-ink-tertiary">
                  {file ? `${(file.size / 1024).toFixed(0)} KB · click to replace` : 'Up to 10 MB'}
                </span>
              </button>
              <input
                ref={fileInput}
                id="knowledge-file"
                type="file"
                accept=".pdf,.md,.markdown,.txt,application/pdf,text/plain,text/markdown"
                className="sr-only"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </div>
          ) : (
            <div>
              <Label htmlFor="knowledge-content">Policy content</Label>
              <Textarea
                id="knowledge-content"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                rows={8}
                placeholder="Paste the policy or guidance. Headings and lists are preserved for retrieval."
                className="min-h-40 font-mono text-[11.5px] leading-relaxed"
              />
              <FieldError>
                {content.length > 0 && content.trim().length < 20
                  ? 'Add at least 20 characters of content'
                  : ''}
              </FieldError>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              <Upload aria-hidden="true" />
              Add and index
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
