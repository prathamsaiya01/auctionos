import { io, Socket } from 'socket.io-client';
import { getRuntimeSocketUrl } from './runtimeUrls';

let socket: Socket | null = null;
let activeToken: string | null = null;
let activeTeamId: string | null = null;

export function getSocket(token?: string, teamId?: string): Socket {
  const savedToken =
    token !== undefined
      ? token || ''
      : typeof window !== 'undefined'
        ? localStorage.getItem('auctionos_token') || ''
        : '';
  const hasExplicitTeamId = teamId !== undefined;
  const normalizedTeamId = hasExplicitTeamId ? teamId || '' : activeTeamId || '';

  if (
    socket &&
    (activeToken !== savedToken ||
      (hasExplicitTeamId && normalizedTeamId !== (activeTeamId || '')))
  ) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }

  if (!socket) {
    activeToken = savedToken;
    activeTeamId = normalizedTeamId;
    socket = io(getRuntimeSocketUrl(), {
      auth: {
        token: savedToken,
        teamId: normalizedTeamId || undefined
      },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 20,
      reconnectionDelay: 1000
    });
  }

  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
    activeToken = null;
    activeTeamId = null;
  }
}
