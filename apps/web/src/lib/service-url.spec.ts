import { describe, expect, it } from 'vitest';
import { resolveServiceUrl } from './service-url';

describe('resolveServiceUrl', () => {
  it('swaps loopback hosts for the hostname the page was served from', () => {
    expect(resolveServiceUrl('http://localhost:4000/api/v1', '192.168.29.240')).toBe(
      'http://192.168.29.240:4000/api/v1',
    );
    expect(resolveServiceUrl('http://127.0.0.1:4000', '192.168.29.240')).toBe(
      'http://192.168.29.240:4000',
    );
  });

  it('keeps loopback when the page itself is served from loopback', () => {
    expect(resolveServiceUrl('http://localhost:4000/api/v1', 'localhost')).toBe(
      'http://localhost:4000/api/v1',
    );
  });

  it('does not rewrite an explicit service host', () => {
    expect(resolveServiceUrl('https://api.example.com/api/v1', 'app.example.com')).toBe(
      'https://api.example.com/api/v1',
    );
  });

  it('trims trailing slashes and leaves relative paths alone', () => {
    expect(resolveServiceUrl('http://localhost:4000/', '192.168.29.240')).toBe(
      'http://192.168.29.240:4000',
    );
    expect(resolveServiceUrl('/api/v1', '192.168.29.240')).toBe('/api/v1');
  });
});
