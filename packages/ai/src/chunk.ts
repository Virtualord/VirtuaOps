export interface TextChunk {
  content: string;
  heading: string | null;
  tokenCount: number;
}

export interface ChunkOptions {
  maxChars?: number;
  minChars?: number;
  maxChunks?: number;
}

interface Section {
  heading: string | null;
  body: string;
}

function splitSections(text: string): Section[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const sections: Section[] = [];
  let heading: string | null = null;
  let body: string[] = [];

  const flush = () => {
    const content = body.join('\n').trim();
    if (content) sections.push({ heading, body: content });
    body = [];
  };

  for (const line of lines) {
    const match = /^(#{1,4})\s+(.+)$/.exec(line.trim());
    if (match) {
      flush();
      heading = match[2]?.trim() ?? null;
    } else {
      body.push(line);
    }
  }
  flush();

  return sections.length > 0 ? sections : [{ heading: null, body: text.trim() }];
}

function splitLongParagraph(paragraph: string, maxChars: number): string[] {
  const pieces: string[] = [];
  let remaining = paragraph.trim();
  while (remaining.length > maxChars) {
    const window = remaining.slice(0, maxChars);
    const cut = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('; '),
      window.lastIndexOf('\n'),
      window.lastIndexOf(' '),
    );
    const end = cut > maxChars * 0.55 ? cut + 1 : maxChars;
    pieces.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) pieces.push(remaining);
  return pieces;
}

/**
 * Heading-aware chunker for policy documents. Chunks stay close to their
 * section heading so retrieval citations remain meaningful. This is deliberately
 * dependency-free and deterministic for reproducible ingestion tests.
 */
export function chunkDocument(text: string, options: ChunkOptions = {}): TextChunk[] {
  const maxChars = options.maxChars ?? 1_200;
  const minChars = options.minChars ?? 160;
  const maxChunks = options.maxChunks ?? 500;
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const chunks: TextChunk[] = [];

  for (const section of splitSections(normalized)) {
    const paragraphs = section.body
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .flatMap((paragraph) =>
        paragraph.length > maxChars ? splitLongParagraph(paragraph, maxChars) : [paragraph],
      );

    let buffer = '';
    const flush = () => {
      const content = [section.heading ? `## ${section.heading}` : '', buffer.trim()]
        .filter(Boolean)
        .join('\n\n')
        .trim();
      if (content) {
        chunks.push({
          content,
          heading: section.heading,
          tokenCount: Math.max(1, Math.ceil(content.length / 4)),
        });
      }
      buffer = '';
    };

    for (const paragraph of paragraphs) {
      if (!buffer) {
        buffer = paragraph;
        continue;
      }
      if (buffer.length + paragraph.length + 2 <= maxChars) {
        buffer = `${buffer}\n\n${paragraph}`;
      } else {
        flush();
        buffer = paragraph;
      }
    }
    flush();
  }

  // Merge a tiny trailing chunk into its predecessor when they share a heading.
  for (let index = chunks.length - 1; index > 0; index -= 1) {
    const current = chunks[index];
    const previous = chunks[index - 1];
    if (
      current &&
      previous &&
      current.heading === previous.heading &&
      current.content.length < minChars &&
      previous.content.length + current.content.length <= maxChars + minChars
    ) {
      previous.content = `${previous.content}\n\n${current.content}`;
      previous.tokenCount = Math.max(1, Math.ceil(previous.content.length / 4));
      chunks.splice(index, 1);
    }
  }

  return chunks.slice(0, maxChunks);
}
