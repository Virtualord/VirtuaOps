/**
 * Resolves a configured browser service URL.
 *
 * Development configs use loopback so one environment works on the host.
 * On a LAN client, `localhost` points at the client itself, so swap in the
 * hostname the page was served from. Explicit non-loopback hosts (such as a
 * production API) are left untouched.
 */
export function resolveServiceUrl(configured: string, pageHostname?: string): string {
  const fallback = configured.replace(/\/$/, '');
  const hostname =
    pageHostname ?? (typeof window === 'undefined' ? undefined : window.location.hostname);
  if (!hostname) return fallback;

  try {
    const url = new URL(configured);
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]') {
      url.hostname = hostname;
    }
    return url.toString().replace(/\/$/, '');
  } catch {
    return fallback;
  }
}
