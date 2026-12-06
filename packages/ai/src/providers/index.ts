import type { AIProvider } from '../types';
import { MockAIProvider } from './mock';
import { NVIDIAProvider } from './nvidia';

export interface AIProviderFactoryConfig {
  provider: 'mock' | 'nvidia';
  model: string;
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
  maxRetries?: number;
  temperature?: number;
  maxTokens?: number;
}

export function createAIProvider(config: AIProviderFactoryConfig): AIProvider {
  if (config.provider === 'nvidia') {
    return new NVIDIAProvider({
      apiKey: config.apiKey ?? '',
      baseUrl: config.baseUrl ?? 'https://integrate.api.nvidia.com/v1',
      model: config.model,
      timeoutMs: config.timeoutMs ?? 60_000,
      maxRetries: config.maxRetries ?? 2,
      temperature: config.temperature ?? 1,
      maxTokens: config.maxTokens ?? 4_096,
    });
  }
  return new MockAIProvider();
}

export { MockAIProvider } from './mock';
export { NVIDIAProvider, type NVIDIAProviderConfig } from './nvidia';
