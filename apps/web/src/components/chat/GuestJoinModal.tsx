'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { X, MessageSquare, Sparkles, ShieldCheck, ArrowRight } from 'lucide-react';

export interface GuestChatSession {
  guestToken: string;
  guestSessionId: string;
  tournamentId: string;
  displayName: string;
}

export function getGuestSessionStorageKey(tournamentId: string): string {
  return `auctionos_guest_session_${tournamentId}`;
}

export function loadStoredGuestSession(tournamentId: string): GuestChatSession | null {
  if (typeof window === 'undefined' || !tournamentId) return null;
  try {
    const key = getGuestSessionStorageKey(tournamentId);
    const raw = window.sessionStorage.getItem(key) || window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.guestToken && parsed?.displayName && parsed?.tournamentId === tournamentId) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredGuestSession(session: GuestChatSession): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getGuestSessionStorageKey(session.tournamentId);
    const serialized = JSON.stringify(session);
    window.sessionStorage.setItem(key, serialized);
    window.localStorage.setItem(key, serialized);
    window.localStorage.setItem('auctionos_guest_last_name', session.displayName);
  } catch {
    // Ignore private mode quota errors gracefully
  }
}

export function getRememberedGuestName(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const name = window.localStorage.getItem('auctionos_guest_last_name');
    return name && name.trim().length >= 2 ? name.trim() : null;
  } catch {
    return null;
  }
}

export async function ensureGuestSessionForTournament(
  tournamentId: string,
  preferredName?: string | null
): Promise<GuestChatSession | null> {
  const existing = loadStoredGuestSession(tournamentId);
  if (existing) return existing;

  const fallbackName = preferredName?.trim() || getRememberedGuestName();
  if (!fallbackName || fallbackName.length < 2) return null;

  try {
    const res: any = await api.post('/chat/guest-session', {
      tournamentId,
      displayName: fallbackName
    });
    if (res?.data?.guestToken) {
      const nextSession: GuestChatSession = {
        guestToken: res.data.guestToken,
        guestSessionId: res.data.guestSessionId,
        tournamentId: res.data.tournamentId || tournamentId,
        displayName: res.data.displayName || fallbackName
      };
      saveStoredGuestSession(nextSession);
      return nextSession;
    }
  } catch {
    // Non-fatal fallback; modal remains available
  }
  return null;
}

interface GuestJoinModalProps {
  isOpen: boolean;
  tournamentId: string;
  tournamentName?: string;
  existingSession?: GuestChatSession | null;
  onClose?: () => void;
  onJoined: (session: GuestChatSession) => void;
}

export function GuestJoinModal({
  isOpen,
  tournamentId,
  tournamentName,
  existingSession,
  onClose,
  onJoined
}: GuestJoinModalProps) {
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (existingSession?.displayName) {
      setDisplayName(existingSession.displayName);
    } else if (typeof window !== 'undefined') {
      const remembered = window.localStorage.getItem('auctionos_guest_last_name');
      if (remembered) setDisplayName(remembered);
    }
  }, [isOpen, existingSession?.displayName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (/[\u0000-\u001F\u007F]/.test(displayName)) {
      setError('Display name cannot contain control characters.');
      return;
    }
    if (/[<>]/.test(displayName)) {
      setError('Display name cannot contain < or > characters.');
      return;
    }
    const normalized = displayName.trim().replace(/\s+/g, ' ');
    if (normalized.length < 2) {
      setError('Please enter at least 2 characters for your display name.');
      return;
    }
    if (normalized.length > 30) {
      setError('Display name cannot exceed 30 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res: any = await api.post('/chat/guest-session', {
        tournamentId,
        displayName: normalized,
        existingGuestToken: existingSession?.guestToken
      });

      const sessionData: GuestChatSession = {
        guestToken: res.data.guestToken,
        guestSessionId: res.data.guestSessionId,
        tournamentId: res.data.tournamentId,
        displayName: res.data.displayName
      };

      saveStoredGuestSession(sessionData);
      onJoined(sessionData);
    } catch (err: any) {
      setError(err?.message || 'Unable to start guest session. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C0407]/85 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-join-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#3B090D] border-2 border-[#B77B28] shadow-[0_24px_80px_rgba(0,0,0,0.88)] overflow-hidden text-[#FFF7E6]">
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#075C4C] via-[#F0C56C] to-[#B51E22]" />

        <div className="p-6 sm:p-7 space-y-5 relative">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close guest join modal"
              className="absolute top-4 right-4 p-2 rounded-xl text-[#E8C58E] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div className="space-y-2 pr-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#075C4C] border border-[#F0C56C]/50 text-[10px] font-black uppercase tracking-wider text-[#FFF7E6]">
              <Sparkles className="w-3 h-3 text-[#F0C56C]" />
              <span>{tournamentName || 'Live Cricket Auction'}</span>
            </div>

            <h2 id="guest-join-modal-title" className="text-2xl font-black tracking-tight text-[#FFF7E6] font-display uppercase">
              Welcome to AuctionOS
            </h2>
            <p className="text-xs sm:text-sm text-[#F4D79D] leading-relaxed">
              Enter your name to join live auction view &amp; chat
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="guest-display-name-input"
                className="block text-[11px] font-black uppercase tracking-wider text-[#F0C56C] mb-1.5"
              >
                Your Name
              </label>
              <input
                id="guest-display-name-input"
                type="text"
                autoFocus
                maxLength={30}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Rahul Sharma"
                className="w-full px-4 py-3 rounded-2xl bg-[#2A0609] border border-[#B77B28]/55 focus:border-[#F0C56C] focus:outline-none text-sm font-bold text-[#FFF7E6] placeholder-[#E8C58E]/45"
              />
              <div className="flex items-center justify-between mt-1.5 text-[10px] text-[#E8C58E] font-medium">
                <span>2–30 characters · Visible in shared tournament chat</span>
                <span className="tabular-nums">{displayName.trim().length}/30</span>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#B51E22]/25 border border-[#B51E22]/60 text-xs font-bold text-[#FFF7E6]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/70 hover:brightness-110 disabled:opacity-60 text-[#FFF7E6] font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              <span>{submitting ? 'Joining Live Arena...' : 'Join Live Auction'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-2 border-t border-[#B77B28]/30 flex items-center justify-center gap-2 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>No account or password required.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
