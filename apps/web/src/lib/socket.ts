import { io, Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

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
  const normalizedTeamId = teamId || '';

  if (socket && (activeToken !== savedToken || activeTeamId !== normalizedTeamId)) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }

  if (!socket) {
    activeToken = savedToken;
    activeTeamId = normalizedTeamId;
    socket = io(SOCKET_URL, {
      auth: {
        token: savedToken,
        teamId: teamId || undefined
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
