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
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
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
import {
  ChatConnectionStatus,
  ChatRoomConnectionController,
  formatChatStatusLabel,
  mergeUniqueChatMessages
} from './chatConnection';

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
  const [socketStatus, setSocketStatus] = useState<ChatConnectionStatus>('CONNECTING');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [localGuestSession, setLocalGuestSession] = useState<GuestChatSession | null>(null);
  const [mutedList, setMutedList] = useState<any[]>([]);
  const [showMutesDrawer, setShowMutesDrawer] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);

  const isAdminUser = Boolean(
    user && ['SUPER_ADMIN', 'ORG_ADMIN', 'TOURNAMENT_ADMIN'].includes(String(user.role || ''))
  );

  const listRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const isExpandedRef = useRef(defaultExpanded);
  const controllerRef = useRef<ChatRoomConnectionController | null>(null);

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

  const mergeUniqueMessages = useCallback(
    (incoming: ChatMessageItem[], modeMerge: 'replace' | 'prepend' | 'append') => {
      setMessages((prev) => mergeUniqueChatMessages(prev, incoming, modeMerge, tournamentId));
    },
    [tournamentId]
  );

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
    setConnectionError(null);
    setSocketStatus('CONNECTING');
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

  // Connect Socket.IO shared tournament chat room using strict CHAT_JOIN ack state machine
  useEffect(() => {
    if (!tournamentId) return;
    useReactionStore.getState().attachSocketListeners(token || undefined);
    const socket = getSocket(token || undefined);

    const controller = new ChatRoomConnectionController(
      socket,
      {
        tournamentId,
        auctionId: auctionId || undefined,
        guestToken: guestSession?.guestToken || undefined
      },
      {
        onStatusChange: (nextStatus, nextErr) => {
          setSocketStatus(nextStatus);
          setConnectionError(nextErr);
        },
        onJoined: (ack) => {
          mergeUniqueMessages(ack.messages || [], 'replace');
          setHasMore(Boolean(ack.hasMore));
          if (ack.roomState) setRoomState(ack.roomState);
          if (ack.reactionState) {
            useReactionStore.getState().applyServerState(ack.reactionState);
          }
          setTimeout(() => {
            if (isNearBottomRef.current) scrollToBottom(false);
          }, 30);
        },
        onMessage: (msg) => {
          mergeUniqueMessages([msg], 'append');
          if (msg.isPinned) {
            setRoomState((prev) => ({ ...prev, pinnedAnnouncement: msg }));
          }
          if (!isExpandedRef.current || !isNearBottomRef.current) {
            setUnreadCount((c) => c + 1);
          } else {
            setTimeout(() => scrollToBottom(true), 20);
          }
        },
        onMessageDeleted: (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
          setRoomState((prev) =>
            prev.pinnedAnnouncement?.id === payload.messageId
              ? { ...prev, pinnedAnnouncement: null }
              : prev
          );
        },
        onChatCleared: () => {
          setMessages([]);
          setHasMore(false);
          setUnreadCount(0);
          setRoomState((prev) => ({ ...prev, pinnedAnnouncement: null }));
        },
        onRoomStateUpdated: (nextState) => {
          setRoomState(nextState);
        },
        onRoomControlsUpdated: (ctrl) => {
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
        },
        onChatError: (err) => {
          if (err?.message) setChatError(err.message);
        }
      }
    );

    controllerRef.current = controller;
    controller.attach();

    return () => {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      controller.destroy();
    };
  }, [tournamentId, auctionId, token, guestSession?.guestToken, mergeUniqueMessages, scrollToBottom]);

  const handleRetryConnection = useCallback(() => {
    setChatError(null);
    controllerRef.current?.retryNow();
  }, []);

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

  const isRoomLive = socketStatus === 'LIVE';

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatError(null);

    if (!controllerRef.current?.canSendMessage() || !isRoomLive) {
      setChatError(
        connectionError || 'Live chat room is not connected yet. Please wait for Live status or retry.'
      );
      return;
    }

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

  const handleClearChat = async () => {
    if (mode !== 'HOST' || !isAdminUser || clearingChat) return;
    setClearingChat(true);
    setChatError(null);
    setChatNotice(null);
    try {
      await api.delete(`/chat/tournament/${tournamentId}/messages`);
      setMessages([]);
      setHasMore(false);
      setUnreadCount(0);
      setRoomState((prev) => ({ ...prev, pinnedAnnouncement: null }));
      setShowClearConfirm(false);
      setChatNotice('Chat history cleared for all connected users.');
    } catch (err: any) {
      setShowClearConfirm(false);
      setChatError(err?.response?.data?.message || err?.message || 'Failed to clear chat history.');
    } finally {
      setClearingChat(false);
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
    if (!controllerRef.current?.canSendMessage() || !isRoomLive) {
      setChatError(
        connectionError || 'Live chat room is not connected yet. Please wait for Live status or retry.'
      );
      return;
    }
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
      className={`rounded-2xl parchment-surface border-2 border-[#B77B28] shadow-2xl overflow-visible text-[#452016] flex flex-col ${className}`}
    >
      {/* Header Strip (Always visible, click toggles collapse when collapsible) */}
      <div
        onClick={() => collapsible && setIsExpanded((prev) => !prev)}
        className={`px-3 sm:px-4 py-3 bg-gradient-to-b from-[#FFF7E6] to-[#F4D79D]/90 rounded-t-2xl ${!isExpanded ? 'rounded-b-2xl' : ''} border-b border-[#B77B28]/45 flex flex-wrap items-center justify-between gap-2 ${
          collapsible ? 'cursor-pointer hover:brightness-[1.02] transition-all' : ''
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-[#452016]/10 border border-[#B77B28]/60 flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4 text-[#8D1619]" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#452016] truncate font-display">
                Live Auction Chat
              </h3>
              <span
                data-chat-status={socketStatus}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                  socketStatus === 'LIVE'
                    ? 'bg-[#075C4C] text-[#FFF7E6]'
                    : socketStatus === 'CONNECTING'
                      ? 'bg-[#D99A27] text-[#452016]'
                      : 'bg-[#B51E22] text-[#FFF7E6]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    socketStatus === 'LIVE'
                      ? 'bg-emerald-300 animate-pulse'
                      : socketStatus === 'CONNECTING'
                        ? 'bg-[#452016] animate-pulse'
                        : 'bg-[#FFF7E6]'
                  }`}
                />
                <span>{formatChatStatusLabel(socketStatus)}</span>
              </span>
              {socketStatus === 'DISCONNECTED' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRetryConnection();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFDF7] hover:bg-[#F4D79D] border border-[#B51E22]/50 text-[9px] font-black uppercase text-[#8D1619] cursor-pointer"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  <span>Retry</span>
                </button>
              )}
              {!isExpanded && unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#B51E22] text-[#FFF7E6] text-[10px] font-black tabular-nums shadow">
                  {unreadCount} new
                </span>
              )}
            </div>
            <p className="text-[10px] text-[#6E3B1F] truncate">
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
                    ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]/45 hover:brightness-110'
                    : 'bg-[#B51E22] text-[#FFF7E6] border-[#F0C56C]/45 hover:brightness-110'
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
                    ? 'bg-[#D99A27] text-[#452016] border-[#8F5312]/40 hover:brightness-105'
                    : 'bg-[#B51E22] text-[#FFF7E6] border-[#F0C56C]/45 hover:brightness-110'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{isReactionsEnabled ? 'Reactions On' : 'Reactions Off'}</span>
              </button>

              {mutedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMutesDrawer((v) => !v)}
                  className="px-2 py-1 rounded-lg text-[10px] font-black uppercase bg-[#D99A27]/25 text-[#6E3B1F] border border-[#B77B28] cursor-pointer"
                >
                  Muted ({mutedList.length})
                </button>
              )}

              {isAdminUser && (
                <>
                  <span className="h-4 w-px bg-[#B77B28]/45 mx-0.5" aria-hidden="true" />
                  <button
                    type="button"
                    data-testid="admin-clear-chat-button"
                    disabled={clearingChat}
                    onClick={() => {
                      setChatError(null);
                      setChatNotice(null);
                      setShowClearConfirm(true);
                    }}
                    title="Permanently clear all chat messages for this tournament"
                    className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border-2 border-[#B51E22]/80 bg-[#FFFDF7] text-[#8D1619] hover:bg-[#B51E22] hover:text-[#FFF7E6] disabled:opacity-50 cursor-pointer transition-all flex items-center gap-1 shadow-xs"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{clearingChat ? 'Clearing...' : 'Clear Chat'}</span>
                  </button>
                </>
              )}
            </>
          )}

          {mode === 'AUDIENCE' && !user && guestSession && (
            <button
              type="button"
              onClick={() => setShowGuestModal(true)}
              className="px-2.5 py-1 rounded-lg bg-[#FFFDF7] hover:bg-[#F4D79D]/60 border border-[#B77B28]/60 text-[10px] font-bold text-[#452016] flex items-center gap-1 cursor-pointer"
              title="Change your guest display name"
            >
              <Edit3 className="w-3 h-3 text-[#8D1619]" />
              <span className="max-w-[95px] truncate">{guestSession.displayName}</span>
            </button>
          )}

          {collapsible && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-label={isExpanded ? 'Collapse chat' : 'Expand chat'}
              className="p-1.5 rounded-lg bg-[#452016]/10 hover:bg-[#452016]/20 text-[#452016] cursor-pointer"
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
            <div className="px-3.5 py-2 bg-[#D99A27]/20 border-b border-[#B77B28]/40 flex items-start gap-2 text-xs">
              <Pin className="w-3.5 h-3.5 text-[#8D1619] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <span className="text-[9px] font-black uppercase tracking-wider text-[#8D1619] block">
                  Pinned Host Announcement · {roomState.pinnedAnnouncement.senderName}
                </span>
                <p className="text-xs text-[#452016] font-semibold break-words">
                  {roomState.pinnedAnnouncement.message}
                </p>
              </div>
            </div>
          )}

          {/* Muted Participants Drawer (Host Only) */}
          {mode === 'HOST' && showMutesDrawer && mutedList.length > 0 && (
            <div className="px-3.5 py-2 bg-[#3B090D] text-[#FFF7E6] border-b border-[#B77B28]/40 space-y-1.5 max-h-28 overflow-y-auto">
              <span className="text-[9px] font-black uppercase text-[#F0C56C] block">
                Active Mutes ({mutedList.length})
              </span>
              {mutedList.map((m) => (
                <div key={m.id} className="flex items-center justify-between text-xs">
                  <span className="text-[#FFF7E6] truncate">{m.targetDisplayName}</span>
                  <button
                    type="button"
                    onClick={() => handleUnmute(m.id)}
                    className="px-2 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase cursor-pointer"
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
            className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#FFFDF7]"
          >
            {hasMore && (
              <div className="text-center pb-1">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={handleLoadOlder}
                  className="px-3 py-1 rounded-full bg-[#FFF7E6] hover:bg-[#F4D79D]/60 border border-[#B77B28]/60 text-[10px] font-black uppercase tracking-wider text-[#8D1619] cursor-pointer"
                >
                  {loadingOlder ? 'Loading history...' : 'Load older messages'}
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[#6E3B1F]">
                <MessageSquare className="w-9 h-9 text-[#B77B28] mb-2 opacity-70" />
                <p className="text-xs font-bold text-[#452016]">No messages yet in this room</p>
                <p className="text-[11px] text-[#6E3B1F] mt-1">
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
                          ? 'bg-[#075C4C]/12 border-[#075C4C]/40 text-[#073D35]'
                          : isUnsold
                            ? 'bg-[#F4D79D]/40 border-[#B77B28]/40 text-[#6E3B1F]'
                            : isReversed
                              ? 'bg-[#B51E22]/12 border-[#B51E22]/40 text-[#8D1619]'
                              : isStarted
                                ? 'bg-[#D99A27]/20 border-[#B77B28]/50 text-[#452016]'
                                : 'bg-[#FFF7E6] border-[#B77B28]/40 text-[#452016]'
                      }`}
                    >
                      <div className="mt-0.5 shrink-0">
                        {isSold ? (
                          <Sparkles className="w-3.5 h-3.5 text-[#075C4C]" />
                        ) : isStarted ? (
                          <Radio className="w-3.5 h-3.5 text-[#8D1619]" />
                        ) : (
                          <Gavel className="w-3.5 h-3.5 text-[#B77B28]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[9px] font-black uppercase tracking-wider opacity-80">
                            {msg.eventType?.replace(/_/g, ' ') || 'SYSTEM EVENT'}
                          </span>
                          <span className="text-[9px] font-mono opacity-65 shrink-0">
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
                        ? 'bg-[#D99A27]/20 border-[#B77B28]'
                        : isHostMsg
                          ? 'bg-[#B51E22]/10 border-[#B51E22]/35'
                          : isOwnerMsg
                            ? 'bg-[#075C4C]/10 border-[#075C4C]/30'
                            : 'bg-[#FFF7E6]/80 border-[#B77B28]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-xs font-black text-[#452016] truncate max-w-[140px]">
                          {msg.senderName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                            isHostMsg
                              ? 'bg-[#B51E22] text-[#FFF7E6]'
                              : isOwnerMsg
                                ? 'bg-[#075C4C] text-[#FFF7E6]'
                                : 'bg-[#F4D79D] text-[#452016]'
                          }`}
                        >
                          {isHostMsg
                            ? msg.senderSubLabel || 'Host'
                            : isOwnerMsg
                              ? `${msg.senderSubLabel || 'Franchise'} · Owner`
                              : 'Audience'}
                        </span>
                        {isAnnouncement && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#D99A27] text-[#452016] text-[9px] font-black uppercase">
                            Announcement
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[9px] font-mono text-[#8F5312]">
                          {formatTime(msg.createdAt)}
                        </span>

                        {mode === 'HOST' && (
                          <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity ml-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(msg.id)}
                              title="Delete message"
                              className="p-1 rounded hover:bg-[#B51E22]/20 text-[#8F5312] hover:text-[#8D1619] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                            {!isHostMsg && (msg.senderUserId || msg.guestSessionId) && (
                              <button
                                type="button"
                                onClick={() => handleMuteSender(msg)}
                                title={`Mute ${msg.senderName}`}
                                className="p-1 rounded hover:bg-[#D99A27]/30 text-[#8F5312] hover:text-[#452016] cursor-pointer"
                              >
                                <VolumeX className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-[#452016] leading-relaxed break-words">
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
              className="absolute bottom-20 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 text-[#FFF7E6] text-[10px] font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 cursor-pointer z-20"
            >
              <span>New messages ({unreadCount})</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          )}

          {/* Success Feedback Banner */}
          {chatNotice && !chatError && !connectionError && (
            <div className="px-3.5 py-2 bg-[#075C4C]/12 border-t border-[#075C4C]/35 text-[11px] font-bold text-[#073D35] flex items-center justify-between gap-2">
              <span className="truncate">{chatNotice}</span>
              <button
                type="button"
                onClick={() => setChatNotice(null)}
                className="text-[#075C4C] hover:text-[#073D35] font-black cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Error & Connection Feedback Banner */}
          {(connectionError || chatError) && (
            <div className="px-3.5 py-2 bg-[#B51E22]/15 border-t border-[#B51E22]/40 text-[11px] font-bold text-[#8D1619] flex items-center justify-between gap-2">
              <span className="truncate">{connectionError || chatError}</span>
              <div className="flex items-center gap-2 shrink-0">
                {connectionError && (
                  <button
                    type="button"
                    onClick={handleRetryConnection}
                    className="px-2 py-0.5 rounded bg-[#8D1619] text-[#FFF7E6] text-[10px] font-black uppercase cursor-pointer inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
                {chatError && (
                  <button
                    type="button"
                    onClick={() => setChatError(null)}
                    className="text-[#8D1619] hover:text-[#452016] font-black cursor-pointer"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Bottom Composer / Guest Name Prompt */}
          <div className="p-3 bg-[#FFF7E6] rounded-b-2xl border-t border-[#B77B28]/45 relative space-y-2">
            {!isReactionsEnabled && (
              <div className="px-2.5 py-1 rounded-lg bg-[#F4D79D]/50 border border-[#B77B28]/40 text-[10px] font-bold text-[#6E3B1F]">
                Reactions are currently disabled.
              </div>
            )}

            {needsGuestIdentity ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/55">
                <div className="text-xs text-[#452016] font-semibold">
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
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 text-[#FFF7E6] text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer shadow"
                    >
                      Join as Guest
                    </button>
                  )}
                </div>
              </div>
            ) : !roomState.isChatEnabled && (mode !== 'HOST' || !asAnnouncement) ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs font-bold text-[#8D1619] bg-[#B51E22]/10 border border-[#B51E22]/30 rounded-xl">
                  <span>Chat has been disabled by the host.</span>
                  {isReactionsEnabled && (
                    <ReactionSelector tournamentId={tournamentId} onReact={handleSendReaction} />
                  )}
                </div>
                {mode === 'HOST' && (
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#6E3B1F] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={asAnnouncement}
                      onChange={(e) => setAsAnnouncement(e.target.checked)}
                    />
                    <Megaphone className="w-3 h-3 text-[#8D1619]" />
                    <span>Enable Pinned Host Announcement mode to post while chat is off</span>
                  </label>
                )}
              </div>
            ) : (
              <form onSubmit={handleSendMessage} className="space-y-2">
                {mode === 'HOST' && (
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#8D1619] cursor-pointer select-none">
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
                    disabled={socketStatus === 'DISCONNECTED'}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      socketStatus === 'DISCONNECTED'
                        ? 'Live chat disconnected — retry connection to send'
                        : !isRoomLive
                          ? 'Connecting to live chat room...'
                          : mode === 'HOST'
                            ? asAnnouncement
                              ? 'Post an official pinned announcement...'
                              : 'Message all owners & audience...'
                            : 'Share your message in the tournament room...'
                    }
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 focus:border-[#8D1619] focus:outline-none disabled:opacity-60 text-xs text-[#452016] placeholder-[#8F5312]/60"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim() || !isRoomLive}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 disabled:opacity-45 text-[#FFF7E6] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 cursor-pointer shadow"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#6E3B1F]">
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

      {/* Admin Clear Chat Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showClearConfirm}
        onClose={() => {
          if (!clearingChat) setShowClearConfirm(false);
        }}
        onConfirm={handleClearChat}
        title="Clear Chat History?"
        description="Are you sure you want to erase all messages from the chat? This action cannot be undone."
        cancelLabel="Cancel"
        confirmLabel="Clear All Messages"
        variant="danger"
        iconType="alert"
        isLoading={clearingChat}
      />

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
