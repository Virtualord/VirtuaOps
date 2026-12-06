import { localHashEmbedding } from '@virtuaops/shared/embedding';
import { fetchWithRetry } from '../http';
import { ProviderError } from '../types';

export interface EmbeddingProvider {
  readonly name: 'local-hash' | 'nvidia';
  readonly model: string;
  readonly dimensions: number;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

export interface EmbeddingConfig {
  provider: 'local-hash' | 'nvidia';
  model: string;
  dimensions: number;
  batchSize: number;
  timeoutMs?: number;
  maxRetries?: number;
  baseUrl?: string;
  apiKey?: string;
}

export class LocalHashEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'local-hash' as const;
  readonly model: string;
  readonly dimensions: number;

  constructor(dimensions = 1536, model = 'local-hash-v1') {
    this.dimensions = dimensions;
    this.model = model;
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    return Promise.resolve(texts.map((text) => localHashEmbedding(text, this.dimensions)));
  }

  embedQuery(text: string): Promise<number[]> {
    return Promise.resolve(localHashEmbedding(text, this.dimensions));
  }
}

interface EmbeddingApiResponse {
  data?: Array<{ embedding?: number[]; index?: number }>;
}

export class NVIDIAEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'nvidia' as const;
  readonly model: string;
  readonly dimensions: number;
  private readonly config: Required<Pick<EmbeddingConfig, 'baseUrl' | 'apiKey' | 'batchSize'>> &
    Pick<EmbeddingConfig, 'timeoutMs' | 'maxRetries'>;

  constructor(config: EmbeddingConfig) {
    if (!config.apiKey) {
      throw new ProviderError(
        'AI_NOT_CONFIGURED',
        'NVIDIA_EMBEDDING_API_KEY is required for the NVIDIA embedding provider',
      );
    }
    this.model = config.model;
    this.dimensions = config.dimensions;
    this.config = {
      baseUrl: config.baseUrl ?? 'https://integrate.api.nvidia.com/v1',
      apiKey: config.apiKey,
      batchSize: config.batchSize,
      timeoutMs: config.timeoutMs ?? 30_000,
      maxRetries: config.maxRetries ?? 2,
    };
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (let index = 0; index < texts.length; index += this.config.batchSize) {
      const batch = texts.slice(index, index + this.config.batchSize);
      results.push(...(await this.embed(batch, 'passage')));
    }
    return results;
  }

  async embedQuery(text: string): Promise<number[]> {
    const [embedding] = await this.embed([text], 'query');
    if (!embedding) {
      throw new ProviderError('AI_OUTPUT_INVALID', 'Embedding response was empty');
    }
    return embedding;
  }

  private async embed(input: string[], inputType: 'query' | 'passage'): Promise<number[][]> {
    const response = await fetchWithRetry(
      `${this.config.baseUrl.replace(/\/+$/, '')}/embeddings`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          input,
          model: this.model,
          input_type: inputType,
          encoding_format: 'float',
          truncate: 'END',
        }),
      },
      {
        maxRetries: this.config.maxRetries ?? 2,
        timeoutMs: this.config.timeoutMs ?? 30_000,
        providerLabel: 'NVIDIA embeddings',
      },
    );

    const payload = (await response.json()) as EmbeddingApiResponse;
    const rows = payload.data
      ?.slice()
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((item) => item.embedding ?? []);

    if (!rows || rows.length !== input.length) {
      throw new ProviderError(
        'AI_OUTPUT_INVALID',
        'NVIDIA embeddings returned an unexpected number of vectors',
      );
    }

    for (const row of rows) {
      if (row.length !== this.dimensions || row.some((value) => !Number.isFinite(value))) {
        throw new ProviderError(
          'AI_OUTPUT_INVALID',
          `NVIDIA embeddings returned a vector with an unexpected dimension (expected ${this.dimensions})`,
        );
      }
    }

    return rows;
  }
}

export function createEmbeddingProvider(config: EmbeddingConfig): EmbeddingProvider {
  if (config.provider === 'nvidia') {
    return new NVIDIAEmbeddingProvider(config);
  }
  return new LocalHashEmbeddingProvider(config.dimensions, config.model);
}
