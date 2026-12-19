'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import {
  User,
  BarChart3,
  FileText,
  Gavel,
  Eye,
  Save,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Lock,
  Info,
  ShieldAlert
} from 'lucide-react';
import { formatPlayerNumber, validatePlayerBasePrice } from '@auctionos/shared';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';

type EditorTab = 'BASIC' | 'STATS' | 'PROFILE' | 'AUCTION' | 'PREVIEW';

const TABS: Array<{ key: EditorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'BASIC', label: '1. Basic Details', icon: User },
  { key: 'STATS', label: '2. Cricket Statistics', icon: BarChart3 },
  { key: 'PROFILE', label: '3. Player Profile & Notes', icon: FileText },
  { key: 'AUCTION', label: '4. Auction Information', icon: Gavel },
  { key: 'PREVIEW', label: '5. Preview', icon: Eye }
];

interface EditorFormState {
  // Tab 1: Basic Details
  fullName: string;
  photoUrl: string;
  age: string;
  dateOfBirth: string;
  city: string;
  mobileNumber: string;
  whatsappNumber: string;
  email: string;
  role: string;
  battingStyle: string;
  bowlingStyle: string;
  playerNumber: string;

  // Tab 2: Cricket Statistics (blank = '' -> null on save)
  matches: string;
  innings: string;
  runs: string;
  highestScore: string;
  battingAverage: string;
  strikeRate: string;
  centuries: string;
  fifties: string;
  fours: string;
  sixes: string;
  overs: string;
  wickets: string;
  runsConceded: string;
  economy: string;
  bowlingAverage: string;
  bestBowling: string;
  fiveWicketHauls: string;
  catches: string;
  dismissals: string;
  stumpings: string;
  wicketkeepingExperience: string;
  fieldingAchievements: string;
  statsSource: string;

  // Tab 3: Profile & Additional Information
  playerIntro: string;
  experience: string;
  previousTeam: string;
  tournamentExperience: string;
  achievements: string;
  awards: string;
  captaincyExperience: string;
  strengths: string;
  specialSkills: string;
  preferredBattingPosition: string;
  preferredBowlingType: string;
  additionalNotes: string;
  auctioneerNotes: string;

  // Tab 4: Auction Information
  playerCategory: string;
  basePrice: string;
  isMarquee: boolean;
  isActive: boolean;
  auctionTags: string;
  internalAdminNotes: string;
  profileStatus: 'NOT_STARTED' | 'INCOMPLETE' | 'READY_FOR_AUCTION';
}

function strOrBlank(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

function toNullInt(v: string): number | null {
  const clean = v.trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function toNullFloat(v: string): number | null {
  const clean = v.trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

export default function PlayerDetailsEditorPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const playerId = params?.id as string;
  const { token } = useAuthStore();

  const [activeTab, setActiveTab] = useState<EditorTab>('BASIC');
  const [form, setForm] = useState<EditorFormState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);

  useEffect(() => {
    if (!token && typeof window !== 'undefined' && !localStorage.getItem('auctionos_token')) {
      router.replace(`/host/login?redirect=/players/${playerId}`);
    }
  }, [token, router, playerId]);

  // Native browser unsaved changes warning
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const { data: player, isLoading, error, refetch } = useQuery({
    queryKey: ['player-detail-editor', playerId],
    queryFn: async () => {
      const res: any = await api.get(`/players/${playerId}`);
      return res.data;
    },
    enabled: !!playerId,
    retry: false
  });

  // Hydrate initial state when player loads (preserve user edits if dirty!)
  useEffect(() => {
    if (!player || form !== null) return;
    const s = player.stats || {};
    setForm({
      fullName: strOrBlank(player.fullName),
      photoUrl: strOrBlank(player.photoUrl),
      age: strOrBlank(player.age),
      dateOfBirth: player.dateOfBirth ? String(player.dateOfBirth).slice(0, 10) : '',
      city: strOrBlank(player.city),
      mobileNumber: strOrBlank(player.mobileNumber),
      whatsappNumber: strOrBlank(player.whatsappNumber),
      email: strOrBlank(player.email),
      role: strOrBlank(player.role || 'ALL_ROUNDER'),
      battingStyle: strOrBlank(player.battingStyle || 'RIGHT_HAND'),
      bowlingStyle: strOrBlank(player.bowlingStyle || 'NONE'),
      playerNumber: player.playerNumber > 0 ? String(player.playerNumber) : '',

      matches: strOrBlank(s.matches),
      innings: strOrBlank(s.innings),
      runs: strOrBlank(s.runs),
      highestScore: strOrBlank(s.highestScore),
      battingAverage: strOrBlank(s.battingAverage),
      strikeRate: strOrBlank(s.strikeRate),
      centuries: strOrBlank(s.centuries),
      fifties: strOrBlank(s.fifties),
      fours: strOrBlank(s.fours),
      sixes: strOrBlank(s.sixes),
      overs: strOrBlank(s.overs),
      wickets: strOrBlank(s.wickets),
      runsConceded: strOrBlank(s.runsConceded),
      economy: strOrBlank(s.economy),
      bowlingAverage: strOrBlank(s.bowlingAverage),
      bestBowling: strOrBlank(s.bestBowling),
      fiveWicketHauls: strOrBlank(s.fiveWicketHauls),
      catches: strOrBlank(s.catches),
      dismissals: strOrBlank(s.dismissals),
      stumpings: strOrBlank(s.stumpings),
      wicketkeepingExperience: strOrBlank(s.wicketkeepingExperience),
      fieldingAchievements: strOrBlank(s.fieldingAchievements),
      statsSource: strOrBlank(s.statsSource),

      playerIntro: strOrBlank(s.playerIntro),
      experience: strOrBlank(s.experience),
      previousTeam: strOrBlank(player.previousTeam),
      tournamentExperience: strOrBlank(s.tournamentExperience),
      achievements: strOrBlank(s.achievements),
      awards: strOrBlank(s.awards),
      captaincyExperience: strOrBlank(s.captaincyExperience),
      strengths: strOrBlank(s.strengths),
      specialSkills: strOrBlank(s.specialSkills),
      preferredBattingPosition: strOrBlank(s.preferredBattingPosition),
      preferredBowlingType: strOrBlank(s.preferredBowlingType),
      additionalNotes: strOrBlank(s.additionalNotes),
      auctioneerNotes: strOrBlank(s.auctioneerNotes),

      playerCategory: strOrBlank(player.playerCategory || 'MEN'),
      basePrice: strOrBlank(player.basePrice ?? 1000),
      isMarquee: Boolean(player.isMarquee),
      isActive: player.isActive !== false,
      auctionTags: strOrBlank(player.auctionTags),
      internalAdminNotes: strOrBlank(player.internalAdminNotes),
      profileStatus: (player.profileCompletion?.status || player.profileStatus || 'INCOMPLETE') as any
    });
  }, [player, form]);

  const updateField = <K extends keyof EditorFormState>(key: K, val: EditorFormState[K]) => {
    setForm((prev) => {
      if (!prev) return prev;
      const next: EditorFormState = { ...prev, [key]: val };
      if (key === 'playerCategory') {
        const isMarqueeCat = String(val || '').trim().toUpperCase().includes('MARQUEE');
        if (isMarqueeCat) {
          next.isMarquee = true;
        } else if (String(prev.playerCategory || '').trim().toUpperCase().includes('MARQUEE')) {
          next.isMarquee = false;
        }
      } else if (key === 'isMarquee' && val === false) {
        if (String(prev.playerCategory || '').trim().toUpperCase().includes('MARQUEE')) {
          const fallbackCat = String(player?.tournament?.categoryLabel || 'MEN').trim().toUpperCase();
          next.playerCategory = fallbackCat.includes('MARQUEE') ? 'MEN' : fallbackCat;
        }
      }
      return next;
    });
    setDirty(true);
    setFeedback(null);
  };

  const isSoldLocked = Boolean(
    player?.purchases?.length > 0 ||
      player?.allocationStatus === 'SOLD' ||
      player?.allocationStatus === 'MARQUEE_ALLOCATED'
  );

  const missingStatsWarning = useMemo(() => {
    if (!form) return false;
    return ![
      form.matches,
      form.innings,
      form.runs,
      form.wickets,
      form.catches,
      form.bestBowling
    ].some((v) => v.trim() !== '');
  }, [form]);

  const missingCoreChecklist = useMemo(() => {
    if (!form) return [];
    const missing: string[] = [];
    if (!form.fullName.trim()) missing.push('Full Name');
    if (!form.playerCategory.trim()) missing.push('Category');
    if (!form.photoUrl.trim()) missing.push('Player Photograph');
    if (!form.city.trim()) missing.push('City');
    if (!form.age.trim() && !form.dateOfBirth.trim()) missing.push('Age or Date of Birth');
    if (
      !form.playerIntro.trim() &&
      !form.experience.trim() &&
      !form.achievements.trim() &&
      !form.additionalNotes.trim() &&
      !form.auctioneerNotes.trim()
    ) {
      missing.push('Player Profile / Additional Notes');
    }
    return missing;
  }, [form]);

  const handleSave = async (opts: { redirectAfter?: boolean; markReadyOverride?: boolean }) => {
    if (!form || !player) return;
    if (form.fullName.trim().length < 2) {
      setFeedback({ type: 'err', text: 'Full Name must be at least 2 characters.' });
      setActiveTab('BASIC');
      return;
    }

    const basePriceCheck = validatePlayerBasePrice(form.basePrice);
    if (!basePriceCheck.valid || basePriceCheck.value === null) {
      setFeedback({ type: 'err', text: basePriceCheck.error || 'Base Price must be a valid non-negative integer.' });
      setActiveTab('AUCTION');
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, any> = {
        fullName: form.fullName.trim(),
        photoUrl: form.photoUrl.trim() || null,
        age: toNullInt(form.age),
        dateOfBirth: form.dateOfBirth.trim() || null,
        city: form.city.trim() || null,
        mobileNumber: form.mobileNumber.trim() || null,
        whatsappNumber: form.whatsappNumber.trim() || null,
        email: form.email.trim() || null,
        role: form.role,
        battingStyle: form.battingStyle || null,
        bowlingStyle: form.bowlingStyle || null,
        previousTeam: form.previousTeam.trim() || null,
        isMarquee: form.isMarquee,
        isActive: form.isActive,
        auctionTags: form.auctionTags.trim() || null,
        internalAdminNotes: form.internalAdminNotes.trim() || null,
        profileStatus: opts.markReadyOverride ? 'READY_FOR_AUCTION' : form.profileStatus,
        stats: {
          matches: toNullInt(form.matches),
          innings: toNullInt(form.innings),
          runs: toNullInt(form.runs),
          highestScore: toNullInt(form.highestScore),
          battingAverage: toNullFloat(form.battingAverage),
          strikeRate: toNullFloat(form.strikeRate),
          centuries: toNullInt(form.centuries),
          fifties: toNullInt(form.fifties),
          fours: toNullInt(form.fours),
          sixes: toNullInt(form.sixes),
          overs: toNullFloat(form.overs),
          wickets: toNullInt(form.wickets),
          runsConceded: toNullInt(form.runsConceded),
          economy: toNullFloat(form.economy),
          bowlingAverage: toNullFloat(form.bowlingAverage),
          bestBowling: form.bestBowling.trim() || null,
          fiveWicketHauls: toNullInt(form.fiveWicketHauls),
          catches: toNullInt(form.catches),
          dismissals: toNullInt(form.dismissals),
          stumpings: toNullInt(form.stumpings),
          wicketkeepingExperience: form.wicketkeepingExperience.trim() || null,
          fieldingAchievements: form.fieldingAchievements.trim() || null,
          statsSource: form.statsSource.trim() || null,
          playerIntro: form.playerIntro.trim() || null,
          experience: form.experience.trim() || null,
          tournamentExperience: form.tournamentExperience.trim() || null,
          achievements: form.achievements.trim() || null,
          awards: form.awards.trim() || null,
          captaincyExperience: form.captaincyExperience.trim() || null,
          strengths: form.strengths.trim() || null,
          specialSkills: form.specialSkills.trim() || null,
          preferredBattingPosition: form.preferredBattingPosition.trim() || null,
          preferredBowlingType: form.preferredBowlingType.trim() || null,
          additionalNotes: form.additionalNotes.trim() || null,
          auctioneerNotes: form.auctioneerNotes.trim() || null
        }
      };

      if (!isSoldLocked) {
        payload.playerCategory = form.playerCategory;
        payload.basePrice = basePriceCheck.value;
        const num = toNullInt(form.playerNumber);
        if (num && num > 0 && num !== player.playerNumber) {
          payload.playerNumber = num;
        }
      }

      const res: any = await api.patch(`/players/${playerId}`, payload);
      if (opts.markReadyOverride) {
        setForm((prev) => (prev ? { ...prev, profileStatus: 'READY_FOR_AUCTION' } : prev));
      }
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['players-admin-summary'] });
      queryClient.invalidateQueries({ queryKey: ['players-admin-manage'] });
      queryClient.invalidateQueries({ queryKey: ['tournament-players'] });
      queryClient.invalidateQueries({ queryKey: ['players'] });
      await refetch();

      if (opts.redirectAfter) {
        router.push('/players');
      } else {
        setFeedback({
          type: 'ok',
          text: res?.message || 'Player profile saved cleanly.'
        });
      }
    } catch (err: any) {
      // Preserve form state on API error!
      setFeedback({
        type: 'err',
        text: err?.message || 'Unable to save player profile. Your entered changes have been preserved.'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (dirty) {
      setShowUnsavedModal(true);
    } else {
      router.push('/players');
    }
  };

  const publicPreviewStats = useMemo(() => {
    if (!form) return [];
    const pairs: Array<[string, string]> = [
      ['Matches', form.matches],
      ['Innings', form.innings],
      ['Runs', form.runs],
      ['Highest', form.highestScore],
      ['Bat Avg', form.battingAverage],
      ['Strike Rate', form.strikeRate],
      ['Wickets', form.wickets],
      ['Economy', form.economy],
      ['Catches', form.catches]
    ];
    return pairs.filter(([, val]) => val.trim() !== '');
  }, [form]);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <AdminSidebar tournamentId={player?.tournamentId} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title={player?.fullName || 'Edit Player Profile'}
          subtitle={
            player?.tournament
              ? `${player.tournament.name} • Pre-Auction Profile Editor`
              : 'Review & complete player statistics, bio, and auction notes'
          }
          breadcrumbs={[
            { label: 'Admin Dashboard', href: '/dashboard' },
            { label: 'Player Management', href: '/players' },
            { label: player?.fullName || 'Player Editor' }
          ]}
          actions={
            <button
              type="button"
              onClick={handleCancel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Players</span>
            </button>
          }
        />

        <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto w-full space-y-5">
          {isLoading ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-xs font-semibold text-slate-500">
              Loading player profile...
            </div>
          ) : error || !player || !form ? (
            <div className="rounded-2xl bg-white border border-rose-200 p-8 text-center space-y-2">
              <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
              <h2 className="text-base font-black text-slate-900">Unable to load player editor</h2>
              <p className="text-xs text-slate-600">
                {(error as any)?.message || 'You must be an authorized Tournament Host/Admin to edit player profiles.'}
              </p>
            </div>
          ) : (
            <>
              {/* Profile Header Card */}
              <div className="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                    {form.photoUrl ? (
                      <ResponsivePlayerImage imageId={playerId} src={form.photoUrl} alt={form.fullName} fallbackText={form.fullName} className="h-full w-full" />
                    ) : (
                      <span className="text-lg font-black text-slate-400">
                        {form.fullName.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {player.playerNumber > 0 && (
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold">
                          {formatPlayerNumber(player.playerNumber)}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 uppercase">
                        {form.playerCategory}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          form.profileStatus === 'READY_FOR_AUCTION'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : form.profileStatus === 'INCOMPLETE'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {form.profileStatus.replace(/_/g, ' ')}
                      </span>
                      {dirty && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                          Unsaved Changes
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-black text-slate-900 truncate">{form.fullName}</h2>
                    <p className="text-[11px] text-slate-500">
                      Last updated {new Date(player.updatedAt).toLocaleString()}
                      {player.updatedByUser ? ` by ${player.updatedByUser.fullName || player.updatedByUser.email}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('PREVIEW')}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Profile</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave({ redirectAfter: false })}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save &amp; Continue Editing</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave({ redirectAfter: true })}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>

              {feedback && (
                <div
                  className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {feedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Organized 5-Tab Navigation */}
              <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-2xl border border-slate-200 shadow-2xs">
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setActiveTab(t.key)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Content Surface */}
              <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-7 shadow-2xs space-y-6">
                {/* ======================================================= */}
                {/* TAB 1: BASIC DETAILS                                    */}
                {/* ======================================================= */}
                {activeTab === 'BASIC' && (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-base font-black text-slate-900">Basic Details</h3>
                      <p className="text-xs text-slate-500">
                        Personal &amp; playing identity details used across player cards and auction screens.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                        <input
                          type="text"
                          value={form.fullName}
                          onChange={(e) => updateField('fullName', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Player Photograph URL</label>
                        <input
                          type="url"
                          value={form.photoUrl}
                          onChange={(e) => updateField('photoUrl', e.target.value)}
                          placeholder="https://..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Age</label>
                        <input
                          type="number"
                          min={5}
                          max={90}
                          value={form.age}
                          onChange={(e) => updateField('age', e.target.value)}
                          placeholder="Blank if unknown"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth</label>
                        <input
                          type="date"
                          value={form.dateOfBirth}
                          onChange={(e) => updateField('dateOfBirth', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">City</label>
                        <input
                          type="text"
                          value={form.city}
                          onChange={(e) => updateField('city', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Contact Number <span className="text-[10px] font-semibold text-rose-600">(Private — Admin/Host only)</span>
                        </label>
                        <input
                          type="text"
                          value={form.mobileNumber}
                          onChange={(e) => updateField('mobileNumber', e.target.value)}
                          placeholder="Never shown on spectator or owner views"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Playing Role</label>
                        <select
                          value={form.role}
                          onChange={(e) => updateField('role', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white"
                        >
                          <option value="BATSMAN">Batsman</option>
                          <option value="BOWLER">Bowler</option>
                          <option value="ALL_ROUNDER">All-Rounder</option>
                          <option value="WICKET_KEEPER">Wicket-Keeper</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Batting Style</label>
                        <select
                          value={form.battingStyle}
                          onChange={(e) => updateField('battingStyle', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white"
                        >
                          <option value="RIGHT_HAND">Right Hand</option>
                          <option value="LEFT_HAND">Left Hand</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Bowling Style</label>
                        <select
                          value={form.bowlingStyle}
                          onChange={(e) => updateField('bowlingStyle', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white"
                        >
                          <option value="NONE">None / Part-Time</option>
                          <option value="RIGHT_ARM_FAST">Right-Arm Fast</option>
                          <option value="RIGHT_ARM_MEDIUM">Right-Arm Medium</option>
                          <option value="RIGHT_ARM_SPIN">Right-Arm Spin</option>
                          <option value="LEFT_ARM_FAST">Left-Arm Fast</option>
                          <option value="LEFT_ARM_MEDIUM">Left-Arm Medium</option>
                          <option value="LEFT_ARM_SPIN">Left-Arm Spin</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Jersey / Player Number {isSoldLocked && <Lock className="w-3 h-3 inline text-slate-400" />}
                        </label>
                        <input
                          type="number"
                          min={1}
                          disabled={isSoldLocked}
                          value={form.playerNumber}
                          onChange={(e) => updateField('playerNumber', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================================================= */}
                {/* TAB 2: CRICKET STATISTICS                               */}
                {/* ======================================================= */}
                {activeTab === 'STATS' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-black text-slate-900">Cricket Statistics</h3>
                        <p className="text-xs text-slate-500">
                          All statistics are optional. Leave unavailable fields completely blank — missing stats are saved as null, never converted to 0.
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-800 inline-flex items-center gap-1">
                        <Info className="w-3.5 h-3.5" /> Blank stats never render as 0
                      </span>
                    </div>

                    <div className="max-w-md">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Statistics Source</label>
                      <input
                        type="text"
                        value={form.statsSource}
                        onChange={(e) => updateField('statsSource', e.target.value)}
                        placeholder="e.g., CricHeroes, Gokul Cup Season 1 Official Sheet"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm text-slate-900"
                      />
                    </div>

                    {/* Batting Stats */}
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">Batting Statistics</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                        {[
                          ['matches', 'Matches Played'],
                          ['innings', 'Innings'],
                          ['runs', 'Runs'],
                          ['highestScore', 'Highest Score'],
                          ['battingAverage', 'Batting Average'],
                          ['strikeRate', 'Strike Rate'],
                          ['centuries', 'Centuries (100s)'],
                          ['fifties', 'Half-Centuries (50s)'],
                          ['fours', 'Fours (4s)'],
                          ['sixes', 'Sixes (6s)']
                        ].map(([k, lbl]) => (
                          <div key={k}>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">{lbl}</label>
                            <input
                              type="number"
                              step={k === 'battingAverage' || k === 'strikeRate' ? '0.01' : '1'}
                              value={(form as any)[k]}
                              onChange={(e) => updateField(k as keyof EditorFormState, e.target.value)}
                              placeholder="—"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bowling Stats */}
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">Bowling Statistics</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {[
                          ['overs', 'Overs'],
                          ['wickets', 'Wickets'],
                          ['runsConceded', 'Runs Conceded'],
                          ['economy', 'Economy Rate'],
                          ['bowlingAverage', 'Bowling Average'],
                          ['fiveWicketHauls', 'Five-Wicket Hauls']
                        ].map(([k, lbl]) => (
                          <div key={k}>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">{lbl}</label>
                            <input
                              type="number"
                              step={k === 'overs' || k === 'economy' || k === 'bowlingAverage' ? '0.01' : '1'}
                              value={(form as any)[k]}
                              onChange={(e) => updateField(k as keyof EditorFormState, e.target.value)}
                              placeholder="—"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                            />
                          </div>
                        ))}
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Best Bowling Figures</label>
                          <input
                            type="text"
                            value={form.bestBowling}
                            onChange={(e) => updateField('bestBowling', e.target.value)}
                            placeholder="e.g., 4/18"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Fielding Stats */}
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">Fielding Statistics</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Catches</label>
                          <input
                            type="number"
                            value={form.catches}
                            onChange={(e) => updateField('catches', e.target.value)}
                            placeholder="—"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Run Outs / Dismissals</label>
                          <input
                            type="number"
                            value={form.dismissals}
                            onChange={(e) => updateField('dismissals', e.target.value)}
                            placeholder="—"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Stumpings</label>
                          <input
                            type="number"
                            value={form.stumpings}
                            onChange={(e) => updateField('stumpings', e.target.value)}
                            placeholder="—"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================================================= */}
                {/* TAB 3: PLAYER PROFILE & ADDITIONAL INFORMATION          */}
                {/* ======================================================= */}
                {activeTab === 'PROFILE' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="text-base font-black text-slate-900">Player Profile &amp; Additional Information</h3>
                      <p className="text-xs text-slate-500">
                        Rich background, achievements, and host presentation cues. Auctioneer &amp; Additional Notes remain private to Host/Admin screens.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">Player Introduction / Short Bio</label>
                        <textarea
                          rows={3}
                          value={form.playerIntro}
                          onChange={(e) => updateField('playerIntro', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Cricket Experience</label>
                        <input
                          type="text"
                          value={form.experience}
                          onChange={(e) => updateField('experience', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Previous Teams</label>
                        <input
                          type="text"
                          value={form.previousTeam}
                          onChange={(e) => updateField('previousTeam', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Tournament Experience</label>
                        <input
                          type="text"
                          value={form.tournamentExperience}
                          onChange={(e) => updateField('tournamentExperience', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Captaincy Experience</label>
                        <input
                          type="text"
                          value={form.captaincyExperience}
                          onChange={(e) => updateField('captaincyExperience', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Achievements</label>
                        <input
                          type="text"
                          value={form.achievements}
                          onChange={(e) => updateField('achievements', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Awards</label>
                        <input
                          type="text"
                          value={form.awards}
                          onChange={(e) => updateField('awards', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Strengths</label>
                        <input
                          type="text"
                          value={form.strengths}
                          onChange={(e) => updateField('strengths', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Special Skills</label>
                        <input
                          type="text"
                          value={form.specialSkills}
                          onChange={(e) => updateField('specialSkills', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Preferred Batting Position</label>
                        <input
                          type="text"
                          value={form.preferredBattingPosition}
                          onChange={(e) => updateField('preferredBattingPosition', e.target.value)}
                          placeholder="e.g., Opener, #3, Finisher"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Preferred Bowling Type</label>
                        <input
                          type="text"
                          value={form.preferredBowlingType}
                          onChange={(e) => updateField('preferredBowlingType', e.target.value)}
                          placeholder="e.g., Powerplay Seam, Death Over Specialist"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Additional Notes <span className="text-[10px] text-rose-600">(Private — Host/Auctioneer only)</span>
                        </label>
                        <textarea
                          rows={3}
                          value={form.additionalNotes}
                          onChange={(e) => updateField('additionalNotes', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Auctioneer Notes <span className="text-[10px] text-rose-600">(Private — Spoken presenter cues for Host Desk)</span>
                        </label>
                        <textarea
                          rows={3}
                          value={form.auctioneerNotes}
                          onChange={(e) => updateField('auctioneerNotes', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================================================= */}
                {/* TAB 4: AUCTION INFORMATION                              */}
                {/* ======================================================= */}
                {activeTab === 'AUCTION' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="text-base font-black text-slate-900">Auction Information</h3>
                      <p className="text-xs text-slate-500">
                        Configure pool eligibility and admin tags without affecting completed SOLD/UNSOLD financial history.
                      </p>
                    </div>

                    {isSoldLocked && (
                      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 flex items-center gap-2">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>
                          This player is already allocated ({player.allocationStatus}). Category, base price, and purchase history are locked and cannot be altered here.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Player Category</label>
                        <select
                          disabled={isSoldLocked}
                          value={form.playerCategory}
                          onChange={(e) => updateField('playerCategory', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white disabled:bg-slate-100"
                        >
                          <option value="LEGENDS">LEGENDS</option>
                          <option value="MEN">MEN</option>
                          <option value="WOMEN">WOMEN</option>
                          {!['LEGENDS', 'MEN', 'WOMEN'].includes(form.playerCategory) && form.playerCategory && (
                            <option value={form.playerCategory}>{form.playerCategory}</option>
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Base Price (INR)</label>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          disabled={isSoldLocked}
                          value={form.basePrice}
                          onChange={(e) => updateField('basePrice', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 disabled:bg-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Playing Role</label>
                        <select
                          value={form.role}
                          onChange={(e) => updateField('role', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white"
                        >
                          <option value="BATSMAN">Batsman</option>
                          <option value="BOWLER">Bowler</option>
                          <option value="ALL_ROUNDER">All-Rounder</option>
                          <option value="WICKET_KEEPER">Wicket-Keeper</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Special Auction Tags</label>
                        <input
                          type="text"
                          value={form.auctionTags}
                          onChange={(e) => updateField('auctionTags', e.target.value)}
                          placeholder="e.g., Powerplay Specialist, Impact Player"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>

                      <div className="flex items-center gap-6 py-2">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isSoldLocked}
                            checked={form.isMarquee}
                            onChange={(e) => updateField('isMarquee', e.target.checked)}
                            className="accent-slate-900 w-4 h-4"
                          />
                          <span>Marquee Player (Yes/No)</span>
                        </label>

                        <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isSoldLocked}
                            checked={form.isActive}
                            onChange={(e) => updateField('isActive', e.target.checked)}
                            className="accent-emerald-700 w-4 h-4"
                          />
                          <span>Available for Auction</span>
                        </label>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">Profile Readiness Status</label>
                        <select
                          value={form.profileStatus}
                          onChange={(e) => updateField('profileStatus', e.target.value as any)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 bg-white"
                        >
                          <option value="NOT_STARTED">Not Started</option>
                          <option value="INCOMPLETE">Incomplete</option>
                          <option value="READY_FOR_AUCTION">Ready for Auction</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Internal Admin Notes <span className="text-[10px] text-rose-600">(Strictly Private — Never Shown to Owners or Public)</span>
                        </label>
                        <textarea
                          rows={3}
                          value={form.internalAdminNotes}
                          onChange={(e) => updateField('internalAdminNotes', e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ======================================================= */}
                {/* TAB 5: PREVIEW & READINESS CHECKLIST                    */}
                {/* ======================================================= */}
                {activeTab === 'PREVIEW' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-black text-slate-900">Profile Preview &amp; Readiness Check</h3>
                        <p className="text-xs text-slate-500">
                          Verify exactly how spectators &amp; franchise owners see this card vs. private Host/Auctioneer cues.
                        </p>
                      </div>

                      {form.profileStatus !== 'READY_FOR_AUCTION' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSave({ markReadyOverride: true, redirectAfter: false })}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark Profile Ready for Auction</span>
                        </button>
                      )}
                    </div>

                    {/* Completion Diagnostics */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                        <span className="font-black text-slate-800 block uppercase">Core Fields Check</span>
                        {missingCoreChecklist.length === 0 ? (
                          <p className="text-emerald-700 font-semibold">All recommended core profile fields are populated.</p>
                        ) : (
                          <ul className="list-disc pl-4 text-amber-800 space-y-0.5">
                            {missingCoreChecklist.map((m) => (
                              <li key={m}>Missing: {m}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 space-y-2 text-xs">
                        <span className="font-black text-sky-900 block uppercase">Optional Statistics Status</span>
                        {missingStatsWarning ? (
                          <p className="text-sky-800">
                            Informational notice: No numeric cricket statistics are entered yet. You can still mark this profile Ready for Auction.
                          </p>
                        ) : (
                          <p className="text-emerald-800 font-semibold">
                            Cricket statistics entered ({publicPreviewStats.length} visible metrics). Blank fields remain hidden.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Side-by-Side Public Card vs Host Cues */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                      <div className="rounded-2xl border-2 border-[#B77B28] bg-gradient-to-br from-[#650F13] to-[#3B090D] p-5 text-[#FFF7E6] space-y-4">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase">
                          Public Spectator / Owner Preview
                        </span>
                        <div className="flex items-center gap-4">
                          <div className="w-16 h-16 rounded-2xl bg-[#2A0609] border border-[#F0C56C] overflow-hidden flex items-center justify-center shrink-0">
                            {form.photoUrl ? (
                              <ResponsivePlayerImage imageId={playerId} src={form.photoUrl} alt={form.fullName} fallbackText={form.fullName} className="h-full w-full" />
                            ) : (
                              <span className="text-lg font-black text-[#F0C56C]">{form.fullName.slice(0, 2)}</span>
                            )}
                          </div>
                          <div>
                            <h4 className="text-xl font-black font-display uppercase">{form.fullName}</h4>
                            <p className="text-xs text-[#F4D79D]">
                              {form.playerCategory} • {form.role.replace(/_/g, ' ')} {form.city ? `• ${form.city}` : ''}
                            </p>
                            <p className="text-xs font-black text-[#F0C56C] mt-1">
                              Base: ₹{Number(form.basePrice || 0).toLocaleString('en-IN')}
                            </p>
                          </div>
                        </div>

                        {publicPreviewStats.length > 0 && (
                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#B77B28]/40 text-center text-xs">
                            {publicPreviewStats.map(([label, val]) => (
                              <div key={label} className="p-2 rounded-xl bg-[#240406]/80 border border-[#B77B28]/35">
                                <span className="text-[9px] text-[#F4D79D] uppercase block">{label}</span>
                                <span className="font-black text-[#FFF7E6]">{val}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {form.playerIntro && (
                          <p className="text-xs text-[#FFF0CB] bg-[#240406]/60 p-3 rounded-xl border border-[#B77B28]/30">
                            {form.playerIntro}
                          </p>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-3 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 text-[10px] font-black uppercase">
                          Host / Auctioneer Only (Private)
                        </span>
                        <div>
                          <strong className="text-slate-800 block">Auctioneer Cue Notes:</strong>
                          <p className="text-slate-600 mt-0.5 whitespace-pre-wrap">
                            {form.auctioneerNotes || 'None entered'}
                          </p>
                        </div>
                        <div>
                          <strong className="text-slate-800 block">Additional Notes:</strong>
                          <p className="text-slate-600 mt-0.5 whitespace-pre-wrap">
                            {form.additionalNotes || 'None entered'}
                          </p>
                        </div>
                        <div>
                          <strong className="text-slate-800 block">Internal Admin Notes:</strong>
                          <p className="text-slate-600 mt-0.5 whitespace-pre-wrap">
                            {form.internalAdminNotes || 'None entered'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Bottom Action Footer */}
                <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave({ redirectAfter: false })}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                    >
                      Save &amp; Continue Editing
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave({ redirectAfter: true })}
                      className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Unsaved Changes Confirmation Dialog */}
      {showUnsavedModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-black text-slate-900">Discard unsaved changes?</h3>
            <p className="text-xs text-slate-600">
              You have unsaved edits to <strong>{form?.fullName}</strong>. Leaving now will discard those edits.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnsavedModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => router.push('/players')}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Discard &amp; Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
