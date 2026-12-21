/**
 * Sanitizza un URL esterno prima di renderizzarlo in `<a href>` o aprirlo in nuove schede.
 * Consente esclusivamente URL assoluti `https://` o `http://` privi di credenziali.
 * Blocca `javascript:`, `data:`, `vbscript:`, `file:`, URL protocol-relative (`//host`),
 * backslash offuscati e credenziali embedded (`https://user:pass@host`).
 */
export function toSafeExternalUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096) return null;

  // Blocca caratteri di controllo (es. \n, \r, \t, \0 usati per offuscare javascript:)
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  // Blocca protocol-relative (//host) e path relativi o con backslash (\)
  if (trimmed.startsWith('//') || trimmed.startsWith('/') || trimmed.startsWith('\\')) {
    return null;
  }

  // Blocca schemi pericolosi espliciti prima del parsing
  if (/^(javascript|data|vbscript|file|about|blob):/i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username !== '' || parsed.password !== '') {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}
