// Identità della build servita: unica risposta possibile a "quale versione è online".

function readConstant(read: () => string, fallback: string): string {
  try {
    const value = read();
    return typeof value === 'string' && value ? value : fallback;
  } catch {
    return fallback;
  }
}

export const BUILD_INFO = {
  commit: readConstant(() => __BUILD_COMMIT__, 'dev'),
  branch: readConstant(() => __BUILD_BRANCH__, 'dev'),
  builtAt: readConstant(() => __BUILD_TIME__, 'dev'),
};

export function logBuildInfo(): void {
  const line = `[H2W build] ${BUILD_INFO.commit} · ${BUILD_INFO.branch} · ${BUILD_INFO.builtAt}`;
  try {
    console.info(line);
  } catch {
    // console non disponibile: nessun errore deve fermare il bootstrap
  }
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-build-commit', BUILD_INFO.commit);
    document.documentElement.setAttribute('data-build-branch', BUILD_INFO.branch);
  }
}
