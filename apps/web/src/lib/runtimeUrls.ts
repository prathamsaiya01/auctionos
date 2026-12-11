function isLocalDevHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function isConfiguredExternalUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return !isLocalDevHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function getRuntimeApiOrigin(): string {
  const envApi = process.env.NEXT_PUBLIC_API_URL;
  if (isConfiguredExternalUrl(envApi)) {
    return envApi!.replace(/\/api\/v1\/?$/, '');
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port, origin } = window.location;
    if (isLocalDevHost(hostname)) {
      return `http://${hostname}:4000`;
    }
    if (protocol === 'http:' && (port === '3000' || port === '3001')) {
      return `http://${hostname}:4000`;
    }
    return origin;
  }
  return 'http://127.0.0.1:4000';
}

export function getRuntimeApiUrl(): string {
  const envApi = process.env.NEXT_PUBLIC_API_URL;
  if (isConfiguredExternalUrl(envApi)) {
    return envApi!.replace(/\/+$/, '');
  }
  return `${getRuntimeApiOrigin()}/api/v1`;
}

export function getRuntimeSocketUrl(): string {
  const envSocket = process.env.NEXT_PUBLIC_SOCKET_URL;
  if (isConfiguredExternalUrl(envSocket)) {
    return envSocket!.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port, origin } = window.location;
    if (isLocalDevHost(hostname)) {
      return `http://${hostname}:4000`;
    }
    if (protocol === 'http:' && (port === '3000' || port === '3001')) {
      return `http://${hostname}:4000`;
    }
    return origin;
  }
  return 'http://127.0.0.1:4000';
}
