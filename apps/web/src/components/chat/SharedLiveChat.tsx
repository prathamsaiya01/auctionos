'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import {
  ChatMessageItem,
  ChatRoomState,
  SOCKET_EVENTS
} from '@auctionos/shared';
import {
  GuestJoinModal,
  GuestChatSession,
  loadStoredGuestSession
} from './GuestJoinModal';
import { ReactionSelector } from './ReactionSelector';
import { ReactionLeaderboardBar } from './ReactionLeaderboardBar';
import { useReactionStore } from '@/stores/reactionStore';
import {
  MessageSquare,
  Send,
  ChevronDown,
  ChevronUp,
  Pin,
  Trash2,
  VolumeX,
  Volume2,
  ShieldAlert,
  Crown,
  Users,
  Radio,
  Sparkles,
  Gavel,
  RefreshCw,
  Edit3,
  Megaphone
} from 'lucide-react';

interface SharedLiveChatProps {
  tournamentId: string;
  tournamentName?: string;
  auctionId?: string | null;
  mode: 'HOST' | 'OWNER' | 'AUDIENCE';
  collapsible?: boolean;
  defaultExpanded?: boolean;
  onRequireGuestName?: () => void;
  guestSessionOverride?: GuestChatSession | null;
  onGuestSessionUpdated?: (session: GuestChatSession) => void;
  className?: string;
}

const MAX_LEN = 500;

export function SharedLiveChat({
  tournamentId,
  tournamentName,
  auctionId,
  mode,
  collapsible = true,
  defaultExpanded = false,
  guestSessionOverride,
  onGuestSessionUpdated,
  className = ''
}: SharedLiveChatProps) {
  const { user, token } = useAuthStore();
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [roomState, setRoomState] = useState<ChatRoomState>({
    tournamentId,
    isChatEnabled: true,
    isReactionsEnabled: true,
    slowModeSeconds: 0,
    pinnedAnnouncement: null
  });
  const reactionsRoomEnabled = useReactionStore(
    (s) => s.rooms[tournamentId]?.isReactionsEnabled
  );
  const isReactionsEnabled =
    typeof reactionsRoomEnabled === 'boolean'
      ? reactionsRoomEnabled
      : roomState.isReactionsEnabled ?? true;
  const [draft, setDraft] = useState('');
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [socketStatus, setSocketStatus] = useState<'CONNECTED' | 'RECONNECTING' | 'SYNCING'>('SYNCING');
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [localGuestSession, setLocalGuestSession] = useState<GuestChatSession | null>(null);
  const [mutedList, setMutedList] = useState<any[]>([]);
  const [showMutesDrawer, setShowMutesDrawer] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const isExpandedRef = useRef(defaultExpanded);

  const guestSession = guestSessionOverride ?? localGuestSession;

  useEffect(() => {
    isExpandedRef.current = isExpanded;
    if (isExpanded) {
      setUnreadCount(0);
    }
  }, [isExpanded]);

  // Restore guest session for Audience mode seamlessly across refreshes
  useEffect(() => {
    if (!tournamentId || mode !== 'AUDIENCE' || guestSessionOverride) return;
    const stored = loadStoredGuestSession(tournamentId);
    if (stored) {
      setLocalGuestSession(stored);
    }
  }, [tournamentId, mode, guestSessionOverride]);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    });
    setIsNearBottom(true);
    isNearBottomRef.current = true;
    setUnreadCount(0);
  }, []);

  const mergeUniqueMessages = useCallback((incoming: ChatMessageItem[], modeMerge: 'replace' | 'prepend' | 'append') => {
    setMessages((prev) => {
      const map = new Map<string, ChatMessageItem>();
      const base =
        modeMerge === 'replace'
          ? incoming
          : modeMerge === 'prepend'
            ? [...incoming, ...prev]
            : [...prev, ...incoming];

      for (const item of base) {
        if (!item?.id) continue;
        map.set(item.id, item);
      }

      return Array.from(map.values()).sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    });
  }, []);

  // Load initial REST history immediately
  const loadInitialHistory = useCallback(async () => {
    if (!tournamentId) return;
    try {
      const res: any = await api.get(`/chat/tournament/${tournamentId}/messages?limit=50`);
      if (res?.data) {
        mergeUniqueMessages(res.data.messages || [], 'replace');
        setHasMore(Boolean(res.data.hasMore));
        if (res.data.roomState) {
          setRoomState(res.data.roomState);
        }
        setTimeout(() => scrollToBottom(false), 40);
      }
    } catch {
      // Initial fallback silently retried on socket join
    }
  }, [tournamentId, mergeUniqueMessages, scrollToBottom]);

  // Reset local room messages immediately when switching between auction categories cleanly
  useEffect(() => {
    setMessages([]);
    setHasMore(false);
    setChatError(null);
    setUnreadCount(0);
    setRoomState({
      tournamentId,
      isChatEnabled: true,
      isReactionsEnabled: true,
      slowModeSeconds: 0,
      pinnedAnnouncement: null
    });
    loadInitialHistory();
  }, [tournamentId, loadInitialHistory]);

  const loadMutes = useCallback(async () => {
    if (mode !== 'HOST' || !tournamentId || !token) return;
    try {
      const res: any = await api.get(`/chat/tournament/${tournamentId}/mutes`);
      setMutedList(res.data || []);
    } catch {
      // Ignore non-critical load error
    }
  }, [mode, tournamentId, token]);

  useEffect(() => {
    if (mode === 'HOST' && isExpanded) {
      loadMutes();
    }
  }, [mode, isExpanded, loadMutes]);

  // Connect Socket.IO shared tournament chat room
  useEffect(() => {
    if (!tournamentId) return;
    useReactionStore.getState().attachSocketListeners(token || undefined);
    const socket = getSocket(token || undefined);

    const joinChatRoom = () => {
      setSocketStatus('CONNECTED');
      socket.emit(
        SOCKET_EVENTS.CHAT_JOIN,
        {
          tournamentId,
          auctionId: auctionId || undefined,
          guestToken: guestSession?.guestToken || undefined
        },
        (ack: any) => {
          if (ack?.ok) {
            mergeUniqueMessages(ack.messages || [], 'replace');
            setHasMore(Boolean(ack.hasMore));
            if (ack.roomState) setRoomState(ack.roomState);
            if (ack.reactionState) {
              useReactionStore.getState().applyServerState(ack.reactionState);
            }
            setTimeout(() => {
              if (isNearBottomRef.current) scrollToBottom(false);
            }, 30);
          }
        }
      );
    };

    const onDisconnect = () => setSocketStatus('RECONNECTING');
    const onReconnectAttempt = () => setSocketStatus('RECONNECTING');

    const onMessage = (msg: ChatMessageItem) => {
      if (!msg || msg.tournamentId !== tournamentId) return;
      mergeUniqueMessages([msg], 'append');
      if (msg.isPinned) {
        setRoomState((prev) => ({ ...prev, pinnedAnnouncement: msg }));
      }
      if (!isExpandedRef.current || !isNearBottomRef.current) {
        setUnreadCount((c) => c + 1);
      } else {
        setTimeout(() => scrollToBottom(true), 20);
      }
    };

    const onMessageDeleted = (payload: { tournamentId: string; messageId: string }) => {
      if (!payload || payload.tournamentId !== tournamentId) return;
      setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
      setRoomState((prev) =>
        prev.pinnedAnnouncement?.id === payload.messageId
          ? { ...prev, pinnedAnnouncement: null }
          : prev
      );
    };

    const onRoomStateUpdated = (nextState: ChatRoomState) => {
      if (!nextState || nextState.tournamentId !== tournamentId) return;
      setRoomState(nextState);
    };

    const onRoomControlsUpdated = (ctrl: {
      tournamentId: string;
      isChatEnabled?: boolean;
      isReactionsEnabled?: boolean;
      slowModeSeconds?: number;
    }) => {
      if (!ctrl || ctrl.tournamentId !== tournamentId) return;
      setRoomState((prev) => ({
        ...prev,
        isChatEnabled:
          typeof ctrl.isChatEnabled === 'boolean' ? ctrl.isChatEnabled : prev.isChatEnabled,
        isReactionsEnabled:
          typeof ctrl.isReactionsEnabled === 'boolean'
            ? ctrl.isReactionsEnabled
            : prev.isReactionsEnabled,
        slowModeSeconds:
          typeof ctrl.slowModeSeconds === 'number' ? ctrl.slowModeSeconds : prev.slowModeSeconds
      }));
    };

    const onChatError = (err: { message?: string; tournamentId?: string }) => {
      if (err?.tournamentId && err.tournamentId !== tournamentId) return;
      if (err?.message) setChatError(err.message);
    };

    socket.on('connect', joinChatRoom);
    socket.on('disconnect', onDisconnect);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on(SOCKET_EVENTS.CHAT_MESSAGE, onMessage);
    socket.on(SOCKET_EVENTS.CHAT_MESSAGE_DELETED, onMessageDeleted);
    socket.on(SOCKET_EVENTS.CHAT_STATE_UPDATED, onRoomStateUpdated);
    socket.on(SOCKET_EVENTS.ROOM_CONTROLS_UPDATED, onRoomControlsUpdated);
    socket.on(SOCKET_EVENTS.CHAT_ERROR, onChatError);

    if (socket.connected) {
      joinChatRoom();
    } else {
      setSocketStatus('SYNCING');
    }

    return () => {
      socket.emit(SOCKET_EVENTS.CHAT_LEAVE, { tournamentId });
      socket.off('connect', joinChatRoom);
      socket.off('disconnect', onDisconnect);
      socket.off('reconnect_attempt', onReconnectAttempt);
      socket.off(SOCKET_EVENTS.CHAT_MESSAGE, onMessage);
      socket.off(SOCKET_EVENTS.CHAT_MESSAGE_DELETED, onMessageDeleted);
      socket.off(SOCKET_EVENTS.CHAT_STATE_UPDATED, onRoomStateUpdated);
      socket.off(SOCKET_EVENTS.ROOM_CONTROLS_UPDATED, onRoomControlsUpdated);
      socket.off(SOCKET_EVENTS.CHAT_ERROR, onChatError);
    };
  }, [tournamentId, auctionId, token, guestSession?.guestToken, mergeUniqueMessages, scrollToBottom]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom <= 72;
    setIsNearBottom(near);
    isNearBottomRef.current = near;
    if (near) {
      setUnreadCount(0);
    }
  };

  const handleLoadOlder = async () => {
    if (!messages.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0].createdAt;
      const res: any = await api.get(
        `/chat/tournament/${tournamentId}/messages?before=${encodeURIComponent(oldest)}&limit=50`
      );
      if (res?.data) {
        mergeUniqueMessages(res.data.messages || [], 'prepend');
        setHasMore(Boolean(res.data.hasMore));
      }
    } catch {
      setChatError('Unable to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatError(null);

    if (mode === 'AUDIENCE' && !user && !guestSession?.guestToken) {
      setShowGuestModal(true);
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_LEN) {
      setChatError(`Message exceeds ${MAX_LEN} characters.`);
      return;
    }

    setSending(true);
    try {
      const headers: Record<string, string> = {};
      if (!token && guestSession?.guestToken) {
        headers['x-guest-token'] = guestSession.guestToken;
      }

      const res: any = await api.post(
        `/chat/tournament/${tournamentId}/messages`,
        {
          auctionId: auctionId || undefined,
          message: trimmed,
          asAnnouncement: mode === 'HOST' ? asAnnouncement : false,
          guestToken: !token ? guestSession?.guestToken : undefined
        },
        { headers }
      );

      if (res?.data) {
        mergeUniqueMessages([res.data], 'append');
        setTimeout(() => scrollToBottom(true), 20);
      }

      setDraft('');
      if (asAnnouncement) setAsAnnouncement(false);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleChatEnabled = async () => {
    if (mode !== 'HOST') return;
    setChatError(null);
    try {
      const res: any = await api.patch(`/chat/tournament/${tournamentId}/settings`, {
        isChatEnabled: !roomState.isChatEnabled
      });
      if (res?.data) setRoomState(res.data);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to update chat setting.');
    }
  };

  const handleToggleReactionsEnabled = async () => {
    if (mode !== 'HOST') return;
    setChatError(null);
    try {
      const nextVal = !isReactionsEnabled;
      const res: any = await api.patch(`/chat/tournament/${tournamentId}/settings`, {
        isReactionsEnabled: nextVal
      });
      if (res?.data) setRoomState(res.data);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to update reactions setting.');
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (mode !== 'HOST') return;
    try {
      await api.delete(`/chat/tournament/${tournamentId}/messages/${messageId}`);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err: any) {
      setChatError(err?.message || 'Failed to delete message.');
    }
  };

  const handleMuteSender = async (msg: ChatMessageItem) => {
    if (mode !== 'HOST') return;
    try {
      await api.post(`/chat/tournament/${tournamentId}/mutes`, {
        targetUserId: msg.senderUserId || undefined,
        targetGuestSessionId: msg.guestSessionId || undefined,
        targetDisplayName: msg.senderName,
        reason: 'Host moderation'
      });
      await loadMutes();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to mute participant.');
    }
  };

  const handleUnmute = async (muteId: string) => {
    if (mode !== 'HOST') return;
    try {
      await api.post(`/chat/tournament/${tournamentId}/unmute`, { muteId });
      await loadMutes();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to unmute participant.');
    }
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const handleSendReaction = async (
    reactionId: string,
    dialogueId?: string,
    dialoguePhrase?: string
  ) => {
    setChatError(null);
    if (mode === 'AUDIENCE' && !user && !guestSession?.guestToken) {
      setShowGuestModal(true);
      return;
    }

    const senderDisplayName = user?.fullName || guestSession?.displayName || 'Viewer';
    const senderRole = mode === 'HOST' ? 'HOST' : mode === 'OWNER' ? 'OWNER' : 'AUDIENCE';

    const res = await useReactionStore.getState().sendReaction({
      roomId: tournamentId,
      auctionId,
      reactionId,
      dialogueId,
      dialoguePhrase,
      displayName: senderDisplayName,
      senderRole,
      guestToken: guestSession?.guestToken || undefined,
      authToken: token || undefined
    });

    if (!res.ok && res.error) {
      setChatError(res.error);
    }
  };

  const needsGuestIdentity = mode === 'AUDIENCE' && !user && !guestSession?.guestToken;

  // Hide completely on non-Host interfaces when both chat and reactions are disabled cleanly
  if (mode !== 'HOST' && !roomState.isChatEnabled && !isReactionsEnabled) {
    return null;
  }

  return (
    <div
      className={`rounded-2xl bg-[#05122c]/95 border border-[#126BFF]/40 shadow-2xl overflow-visible text-white flex flex-col ${className}`}
    >
      {/* Header Strip (Always visible, click toggles collapse when collapsible) */}
      <div
        onClick={() => collapsible && setIsExpanded((prev) => !prev)}
        className={`px-4 py-3 bg-[#081b41] rounded-t-2xl ${!isExpanded ? 'rounded-b-2xl' : ''} border-b border-blue-500/25 flex items-center justify-between gap-2 ${
          collapsible ? 'cursor-pointer hover:bg-[#0a214f] transition-colors' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4 text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white truncate">
                Live Auction Chat
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase ${
                  socketStatus === 'CONNECTED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    socketStatus === 'CONNECTED' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                <span>{socketStatus === 'CONNECTED' ? 'LIVE' : 'SYNC'}</span>
              </span>
              {!isExpanded && unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#FF183D] text-white text-[10px] font-black tabular-nums shadow">
                  {unreadCount} new
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-400 truncate">
              {tournamentName || 'Tournament Shared Room'} · Host, Owners &amp; Audience
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap" onClick={(e) => e.stopPropagation()}>
          {mode === 'HOST' && isExpanded && (
            <>
              <button
                type="button"
                onClick={handleToggleChatEnabled}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all flex items-center gap-1 ${
                  roomState.isChatEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40 hover:bg-emerald-500/25'
                    : 'bg-rose-500/20 text-rose-300 border-rose-400/40 hover:bg-rose-500/30'
                }`}
              >
                {roomState.isChatEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                <span>{roomState.isChatEnabled ? 'Chat On' : 'Chat Off'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleReactionsEnabled}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all flex items-center gap-1 ${
                  isReactionsEnabled
                    ? 'bg-amber-500/15 text-amber-300 border-amber-400/40 hover:bg-amber-500/25'
                    : 'bg-rose-500/20 text-rose-300 border-rose-400/40 hover:bg-rose-500/30'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{isReactionsEnabled ? 'Reactions On' : 'Reactions Off'}</span>
              </button>

              {mutedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMutesDrawer((v) => !v)}
                  className="px-2 py-1 rounded-lg text-[10px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-400/40 cursor-pointer"
                >
                  Muted ({mutedList.length})
                </button>
              )}
            </>
          )}

          {mode === 'AUDIENCE' && !user && guestSession && (
            <button
              type="button"
              onClick={() => setShowGuestModal(true)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[10px] font-bold text-sky-200 flex items-center gap-1 cursor-pointer"
              title="Change your guest display name"
            >
              <Edit3 className="w-3 h-3" />
              <span className="max-w-[95px] truncate">{guestSession.displayName}</span>
            </button>
          )}

          {collapsible && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-label={isExpanded ? 'Collapse chat' : 'Expand chat'}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white cursor-pointer"
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Chat Body */}
      {isExpanded && (
        <div className="flex flex-col h-[390px] sm:h-[430px] relative">
          {/* Pinned Host Announcement */}
          {roomState.pinnedAnnouncement && !roomState.pinnedAnnouncement.isDeleted && (
            <div className="px-3.5 py-2 bg-amber-500/15 border-b border-amber-400/30 flex items-start gap-2 text-xs">
              <Pin className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <span className="text-[9px] font-black uppercase tracking-wider text-amber-300 block">
                  Pinned Host Announcement · {roomState.pinnedAnnouncement.senderName}
                </span>
                <p className="text-xs text-amber-100 font-semibold break-words">
                  {roomState.pinnedAnnouncement.message}
                </p>
              </div>
            </div>
          )}

          {/* Muted Participants Drawer (Host Only) */}
          {mode === 'HOST' && showMutesDrawer && mutedList.length > 0 && (
            <div className="px-3.5 py-2 bg-slate-950/90 border-b border-white/10 space-y-1.5 max-h-28 overflow-y-auto">
              <span className="text-[9px] font-black uppercase text-amber-300 block">
                Active Mutes ({mutedList.length})
              </span>
              {mutedList.map((m) => (
                <div key={m.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 truncate">{m.targetDisplayName}</span>
                  <button
                    type="button"
                    onClick={() => handleUnmute(m.id)}
                    className="px-2 py-0.5 rounded bg-emerald-600/30 text-emerald-300 text-[10px] font-black uppercase cursor-pointer"
                  >
                    Unmute
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Messages Scroll Viewport */}
          <div
            ref={listRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#030c20]/90"
          >
            {hasMore && (
              <div className="text-center pb-1">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={handleLoadOlder}
                  className="px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-wider text-sky-300 cursor-pointer"
                >
                  {loadingOlder ? 'Loading history...' : 'Load older messages'}
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                <MessageSquare className="w-9 h-9 text-sky-400/50 mb-2" />
                <p className="text-xs font-bold text-slate-300">No messages yet in this room</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Live auction events and conversation from Host, Owners &amp; Audience appear here.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.senderType === 'SYSTEM_EVENT') {
                  const isSold = msg.eventType === 'SOLD';
                  const isUnsold = msg.eventType === 'UNSOLD';
                  const isReversed = msg.eventType === 'TRANSACTION_REVERSED';
                  const isStarted = msg.eventType === 'AUCTION_STARTED' || msg.eventType === 'AUCTION_RESUMED';

                  return (
                    <div
                      key={msg.id}
                      className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
                        isSold
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                          : isUnsold
                            ? 'bg-slate-800/70 border-slate-600/40 text-slate-200'
                            : isReversed
                              ? 'bg-rose-500/15 border-rose-400/40 text-rose-100'
                              : isStarted
                                ? 'bg-amber-500/15 border-amber-400/40 text-amber-100'
                                : 'bg-blue-500/10 border-blue-400/25 text-sky-100'
                      }`}
                    >
                      <div className="mt-0.5 shrink-0">
                        {isSold ? (
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        ) : isStarted ? (
                          <Radio className="w-3.5 h-3.5 text-amber-300" />
                        ) : (
                          <Gavel className="w-3.5 h-3.5 text-sky-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[9px] font-black uppercase tracking-wider opacity-80">
                            {msg.eventType?.replace(/_/g, ' ') || 'SYSTEM EVENT'}
                          </span>
                          <span className="text-[9px] font-mono opacity-60 shrink-0">
                            {formatTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs font-bold leading-snug break-words mt-0.5">
                          {msg.message}
                        </p>
                      </div>
                    </div>
                  );
                }

                const isHostMsg = msg.senderRole === 'HOST';
                const isOwnerMsg = msg.senderRole === 'OWNER';
                const isAnnouncement = msg.senderType === 'ANNOUNCEMENT';

                return (
                  <div
                    key={msg.id}
                    className={`group p-2.5 rounded-2xl border transition-colors ${
                      isAnnouncement
                        ? 'bg-amber-500/15 border-amber-400/40'
                        : isHostMsg
                          ? 'bg-red-950/35 border-red-400/30'
                          : isOwnerMsg
                            ? 'bg-blue-950/50 border-blue-400/30'
                            : 'bg-[#07193b]/80 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-xs font-black text-white truncate max-w-[140px]">
                          {msg.senderName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                            isHostMsg
                              ? 'bg-[#FF183D] text-white'
                              : isOwnerMsg
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                                : 'bg-white/10 text-sky-300'
                          }`}
                        >
                          {isHostMsg
                            ? msg.senderSubLabel || 'Host'
                            : isOwnerMsg
                              ? `${msg.senderSubLabel || 'Franchise'} · Owner`
                              : 'Audience'}
                        </span>
                        {isAnnouncement && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                            Announcement
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[9px] font-mono text-slate-400">
                          {formatTime(msg.createdAt)}
                        </span>

                        {mode === 'HOST' && (
                          <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity ml-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(msg.id)}
                              title="Delete message"
                              className="p-1 rounded hover:bg-rose-500/25 text-slate-400 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                            {!isHostMsg && (msg.senderUserId || msg.guestSessionId) && (
                              <button
                                type="button"
                                onClick={() => handleMuteSender(msg)}
                                title={`Mute ${msg.senderName}`}
                                className="p-1 rounded hover:bg-amber-500/25 text-slate-400 hover:text-amber-300 cursor-pointer"
                              >
                                <VolumeX className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-100 leading-relaxed break-words">
                      {msg.message}
                    </p>
                  </div>
                );
              })
            )}
          </div>

          {/* Floating "New messages" Jump Button when scrolled up */}
          {!isNearBottom && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="absolute bottom-20 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-[#1677FF] hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 cursor-pointer z-20"
            >
              <span>New messages ({unreadCount})</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          )}

          {/* Error Feedback Banner */}
          {chatError && (
            <div className="px-3.5 py-2 bg-rose-500/20 border-t border-rose-400/40 text-[11px] font-bold text-rose-200 flex items-center justify-between gap-2">
              <span className="truncate">{chatError}</span>
              <button
                type="button"
                onClick={() => setChatError(null)}
                className="text-rose-200 hover:text-white font-black cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Bottom Composer / Guest Name Prompt */}
          <div className="p-3 bg-[#061638] rounded-b-2xl border-t border-blue-500/25 relative space-y-2">
            {!isReactionsEnabled && (
              <div className="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-slate-700/70 text-[10px] font-bold text-slate-300">
                Reactions are currently disabled.
              </div>
            )}

            {needsGuestIdentity ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2 rounded-xl bg-blue-500/10 border border-blue-400/30">
                <div className="text-xs text-sky-200 font-semibold">
                  {roomState.isChatEnabled
                    ? 'Enter your name to participate in live reactions & chat as an Audience Guest.'
                    : 'Chat has been disabled by the host.'}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isReactionsEnabled && (
                    <ReactionSelector tournamentId={tournamentId} onReact={handleSendReaction} />
                  )}
                  {roomState.isChatEnabled && (
                    <button
                      type="button"
                      onClick={() => setShowGuestModal(true)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#1677FF] to-blue-500 hover:from-blue-600 hover:to-blue-500 text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
                    >
                      Join as Guest
                    </button>
                  )}
                </div>
              </div>
            ) : !roomState.isChatEnabled && (mode !== 'HOST' || !asAnnouncement) ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl">
                  <span>Chat has been disabled by the host.</span>
                  {isReactionsEnabled && (
                    <ReactionSelector tournamentId={tournamentId} onReact={handleSendReaction} />
                  )}
                </div>
                {mode === 'HOST' && (
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={asAnnouncement}
                      onChange={(e) => setAsAnnouncement(e.target.checked)}
                    />
                    <Megaphone className="w-3 h-3" />
                    <span>Enable Pinned Host Announcement mode to post while chat is off</span>
                  </label>
                )}
              </div>
            ) : (
              <form onSubmit={handleSendMessage} className="space-y-2">
                {mode === 'HOST' && (
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={asAnnouncement}
                      onChange={(e) => setAsAnnouncement(e.target.checked)}
                    />
                    <Megaphone className="w-3 h-3" />
                    <span>Send as Pinned Host Announcement</span>
                  </label>
                )}

                <div className="flex items-center gap-2">
                  {isReactionsEnabled && (
                    <ReactionSelector tournamentId={tournamentId} onReact={handleSendReaction} />
                  )}
                  <input
                    type="text"
                    maxLength={MAX_LEN}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      mode === 'HOST'
                        ? asAnnouncement
                          ? 'Post an official pinned announcement...'
                          : 'Message all owners & audience...'
                        : 'Share your message in the tournament room...'
                    }
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-[#030c20] border border-blue-500/30 focus:border-[#1677FF] focus:outline-none text-xs text-white placeholder-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="px-3.5 py-2 rounded-xl bg-[#1677FF] hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>
                    {mode === 'HOST'
                      ? 'Posting as Host Moderator'
                      : mode === 'OWNER'
                        ? 'Posting as Franchise Owner (chat only — bidding stays Auctioneer-exclusive)'
                        : guestSession
                          ? `Posting as ${guestSession.displayName} · Audience`
                          : 'Posting as Authenticated Viewer'}
                  </span>
                  <span className="tabular-nums">{draft.length}/{MAX_LEN}</span>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Guest Display Name Modal */}
      <GuestJoinModal
        isOpen={showGuestModal}
        tournamentId={tournamentId}
        tournamentName={tournamentName}
        existingSession={guestSession}
        onClose={() => setShowGuestModal(false)}
        onJoined={(session) => {
          setLocalGuestSession(session);
          onGuestSessionUpdated?.(session);
          setShowGuestModal(false);
          setIsExpanded(true);
        }}
      />
    </div>
  );
}
