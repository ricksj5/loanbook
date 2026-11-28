/**
 * Resolves the backend API base URL for /api/chat and /api/tts.
 * - On AI Studio preview or Node hosts (Render/local): VITE_API_BASE_URL is empty -> uses same-origin `/api/*`.
 * - On static GitHub Pages: set GitHub Actions variable `VITE_API_BASE_URL` to your Cloudflare Worker URL.
 */
export function getApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return raw.trim().replace(/\/+$/, '');
}

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function getApiFetchCredentials(): RequestCredentials {
  // Cross-origin Worker proxy does not need browser cookies; same-origin preview relies on session cookies.
  return getApiBaseUrl() ? 'omit' : 'include';
}

export function isStaticHostWithoutApi(): boolean {
  if (getApiBaseUrl()) return false;
  if (typeof window === 'undefined') return false;
  return window.location.hostname.endsWith('.github.io');
}
