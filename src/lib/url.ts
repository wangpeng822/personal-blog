const rawBase = import.meta.env.BASE_URL || '/';

export const BASE_PATH = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export function withBase(path = ''): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(path)) {
    return path;
  }

  const normalizedPath = path.replace(/^\/+/, '');
  return normalizedPath ? `${BASE_PATH}${normalizedPath}` : BASE_PATH;
}

export function resolveHref(url: string): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(url)) {
    return url;
  }

  return withBase(url);
}

export function stripBase(pathname: string): string {
  if (BASE_PATH === '/') {
    return pathname || '/';
  }

  if (pathname === BASE_PATH.slice(0, -1)) {
    return '/';
  }

  if (pathname.startsWith(BASE_PATH)) {
    return `/${pathname.slice(BASE_PATH.length)}`;
  }

  return pathname || '/';
}

export function absoluteUrl(path: string, site: URL | string | undefined): string {
  const fallbackSite = new URL('https://your-username.github.io');
  const baseSite = site ? new URL(site.toString()) : fallbackSite;
  const resolvedPath = /^https?:\/\//i.test(path) ? path : withBase(path);
  return new URL(resolvedPath, baseSite).toString();
}

export function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}
