import { createEmbeddingProvider } from '@virtuaops/ai';
import { embeddingConfig } from './config';

export const embeddings = createEmbeddingProvider(embeddingConfig);
