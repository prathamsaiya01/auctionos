'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { DEFAULT_FIXED_BID_INCREMENT } from '@auctionos/shared';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { TournamentImportCentre } from '@/components/imports/TournamentImportCentre';
import {
  CheckCircle2,
  AlertCircle,
  Trophy,
  Layers,
  Sliders,
  Users,
  UserCheck,
  Rocket,
  Plus,
  Trash2,
  Wallet,
  Eye,
  Lock,
  Globe,
  Sparkles,
  ArrowLeft,
  ArrowRight
} from 'lucide-react';

interface TournamentWizardProps {
  existingTournament?: any;
  initialStep?: number;
}

const DEFAULT_CATEGORIES = [
  { key: 'LEGENDS', label: 'Legends', enabled: true, order: 1, basePriceMin: 2000 },
  { key: 'MEN', label: 'Men', enabled: true, order: 2, basePriceMin: 1000 },
  { key: 'WOMEN', label: 'Women', enabled: true, order: 3, basePriceMin: 1000 }
];

const STEPS = [
  { num: 1, label: 'Basic Info', icon: Trophy },
  { num: 2, label: 'Categories', icon: Layers },
  { num: 3, label: 'Purse & Rules', icon: Sliders },
  { num: 4, label: 'Franchises', icon: Users },
  { num: 5, label: 'Players & Fields', icon: UserCheck },
  { num: 6, label: 'Publish', icon: Rocket }
];

export function TournamentWizard({ existingTournament, initialStep = 1 }: TournamentWizardProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [step, setStep] = useState(initialStep);
  const [tournamentId, setTournamentId] = useState<string | null>(existingTournament?.id || null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Step 1: Basic & Branding
  const [name, setName] = useState(existingTournament?.name || '');
  const [organizerName, setOrganizerName] = useState(existingTournament?.organizerName || '');
  const [description, setDescription] = useState(existingTournament?.description || '');
  const [season, setSeason] = useState(existingTournament?.season || '2027');
  const [sport, setSport] = useState(existingTournament?.sport || 'Cricket');
  const [logoUrl, setLogoUrl] = useState(existingTournament?.logoUrl || '');
  const [bannerUrl, setBannerUrl] = useState(existingTournament?.bannerUrl || '');
  const [location, setLocation] = useState(existingTournament?.location || '');
  const [startDate, setStartDate] = useState(
    existingTournament?.startDate ? String(existingTournament.startDate).slice(0, 10) : ''
  );
  const [endDate, setEndDate] = useState(
    existingTournament?.endDate ? String(existingTournament.endDate).slice(0, 10) : ''
  );
  const [isPublic, setIsPublic] = useState<boolean>(existingTournament?.isPublic ?? true);
  const [isEventSeries, setIsEventSeries] = useState<boolean>(Boolean(existingTournament?.isEventSeries));
  const [categoryAuctions, setCategoryAuctions] = useState<Array<{ label: string; scheduledAt: string }>>([
    { label: 'Legends Auction', scheduledAt: '' },
    { label: "Men's Auction", scheduledAt: '' },
    { label: "Women's Auction", scheduledAt: '' }
  ]);

  // Step 2: Categories
  const [categories, setCategories] = useState<any[]>(
    Array.isArray(existingTournament?.settings?.categoriesConfigJson) &&
      existingTournament.settings.categoriesConfigJson.length > 0
      ? existingTournament.settings.categoriesConfigJson
      : DEFAULT_CATEGORIES
  );
  const [newCatLabel, setNewCatLabel] = useState('');

  // Step 3: Auction & Purse Config
  const [purseMode, setPurseMode] = useState<'UNIVERSAL' | 'INDIVIDUAL' | 'IMPORTED'>(
    existingTournament?.settings?.purseMode || 'UNIVERSAL'
  );
  const [initialPurse, setInitialPurse] = useState<number>(
    Number(existingTournament?.settings?.initialPurse || 50000)
  );
  const [minSquadSize, setMinSquadSize] = useState<number>(
    Number(existingTournament?.settings?.minSquadLimit || 11)
  );
  const [maxSquadSize, setMaxSquadSize] = useState<number>(
    Number(existingTournament?.settings?.maxSquadLimit || 15)
  );
  const [minBasePrice, setMinBasePrice] = useState<number>(
    Number(existingTournament?.settings?.minBasePrice ?? 1000)
  );
  const [auctionFormat, setAuctionFormat] = useState<string>(
    existingTournament?.auctions?.[0]?.mode || 'HYBRID'
  );
  const [incrementType, setIncrementType] = useState<string>(
    existingTournament?.auctions?.[0]?.rules?.incrementType || 'PRICE_TIER'
  );
  const [fixedIncrement, setFixedIncrement] = useState<number>(
    Number(existingTournament?.auctions?.[0]?.rules?.fixedIncrement || DEFAULT_FIXED_BID_INCREMENT)
  );
  const [countdownSeconds, setCountdownSeconds] = useState<number>(
    Number(existingTournament?.auctions?.[0]?.countdownSeconds || 30)
  );
  const [playerOrderMode, setPlayerOrderMode] = useState<string>(
    existingTournament?.settings?.playerOrderMode || 'CATEGORY_SEQUENCE'
  );
  const [allowUnsoldRound, setAllowUnsoldRound] = useState<boolean>(
    existingTournament?.settings?.allowUnsoldRound ?? true
  );

  // Live fetched detail once created
  const [detailData, setDetailData] = useState<any>(existingTournament || null);

  // Step 4 Manual Quick Franchise
  const [teamName, setTeamName] = useState('');
  const [teamAbbr, setTeamAbbr] = useState('');
  const [teamIndividualPurse, setTeamIndividualPurse] = useState('');
  const [teamColor, setTeamColor] = useState('#2563EB');

  // Step 5 Manual Quick Player + Custom Fields
  const [playerName, setPlayerName] = useState('');
  const [playerCategory, setPlayerCategory] = useState('Legends');
  const [playerRole, setPlayerRole] = useState('ALL_ROUNDER');
  const [playerBasePrice, setPlayerBasePrice] = useState(1000);
  const [playerPhotoUrl, setPlayerPhotoUrl] = useState('');

  const [cfLabel, setCfLabel] = useState('');
  const [cfType, setCfType] = useState('SHORT_TEXT');
  const [cfShowcase, setCfShowcase] = useState(true);
  const [cfLive, setCfLive] = useState(false);

  const refreshDetail = async (id: string) => {
    try {
      const res: any = await api.get(`/tournaments/${id}`);
      setDetailData(res.data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (tournamentId) {
      refreshDetail(tournamentId);
    }
  }, [tournamentId]);

  const persistSteps1to3 = async (targetNextStep?: number) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!name.trim() || name.trim().length < 3) {
      setErrorMsg('Tournament name must be at least 3 characters.');
      return;
    }

    const enabledCats = categories.filter((c) => c.enabled);
    if (enabledCats.length === 0) {
      setErrorMsg('Enable at least one auction category before continuing.');
      return;
    }

    if (minSquadSize > maxSquadSize) {
      setErrorMsg('Minimum squad size cannot exceed maximum squad size.');
      return;
    }

    setSaving(true);
    try {
      let currentId = tournamentId;
      if (!currentId) {
        let orgId = user?.organization?.id;
        if (!orgId) {
          const orgRes: any = await api.get('/organizations');
          orgId = orgRes.data?.[0]?.id;
        }
        if (!orgId) {
          throw new Error('Organization context is unavailable.');
        }

        const createRes: any = await api.post('/tournaments', {
          organizationId: orgId,
          name: name.trim(),
          description: description.trim() || undefined,
          organizerName: organizerName.trim() || undefined,
          logoUrl: logoUrl.trim() || '',
          bannerUrl: bannerUrl.trim() || '',
          sport,
          season: season.trim() || '2027',
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          location: location.trim() || undefined,
          isPublic,
          isEventSeries,
          ...(isEventSeries
            ? {
                categoryAuctions: categoryAuctions
                  .filter((c) => c.label.trim().length > 0)
                  .map((c) => ({
                    label: c.label.trim(),
                    scheduledAt: c.scheduledAt ? new Date(c.scheduledAt).toISOString() : undefined
                  }))
              }
            : {}),
          initialPurse: Number(initialPurse),
          purseMode,
          minSquadSize: Number(minSquadSize),
          maxSquadSize: Number(maxSquadSize),
          minBasePrice: Math.max(0, Number(minBasePrice) || 0),
          categoriesConfig: categories,
          bidIncrementRules: {
            incrementType,
            fixedIncrement: Number(fixedIncrement)
          },
          playerOrderMode,
          allowUnsoldRound,
          auctionFormat,
          countdownSeconds: Number(countdownSeconds)
        });
        currentId = createRes.data.id;
        setTournamentId(currentId);
        setSuccessMsg('Draft tournament created cleanly.');
      } else {
        await api.patch(`/tournaments/${currentId}`, {
          name: name.trim(),
          description: description.trim() || null,
          organizerName: organizerName.trim() || null,
          logoUrl: logoUrl.trim() || '',
          bannerUrl: bannerUrl.trim() || '',
          sport,
          season: season.trim() || '2027',
          startDate: startDate || null,
          endDate: endDate || null,
          location: location.trim() || null,
          isPublic,
          isEventSeries,
          ...(isEventSeries
            ? {
                categoryAuctions: categoryAuctions
                  .filter((c) => c.label.trim().length > 0)
                  .map((c) => ({
                    label: c.label.trim(),
                    scheduledAt: c.scheduledAt ? new Date(c.scheduledAt).toISOString() : undefined
                  }))
              }
            : {}),
          initialPurse: Number(initialPurse),
          purseMode,
          minSquadSize: Number(minSquadSize),
          maxSquadSize: Number(maxSquadSize),
          minBasePrice: Math.max(0, Number(minBasePrice) || 0),
          categoriesConfig: categories,
          bidIncrementRules: {
            incrementType,
            fixedIncrement: Number(fixedIncrement)
          },
          playerOrderMode,
          allowUnsoldRound,
          auctionFormat,
          countdownSeconds: Number(countdownSeconds)
        });
        setSuccessMsg('Tournament configuration saved.');
      }

      if (currentId) await refreshDetail(currentId);
      if (targetNextStep) setStep(targetNextStep);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save tournament configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = () => {
    const clean = newCatLabel.trim();
    if (!clean) return;
    const key = clean.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    if (categories.some((c) => c.key === key)) return;
    setCategories([
      ...categories,
      { key, label: clean, enabled: true, order: categories.length + 1, basePriceMin: 1000 }
    ]);
    setNewCatLabel('');
  };

  const handleApplyUniversalPurseToTeams = async () => {
    if (!tournamentId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res: any = await api.post(`/tournaments/${tournamentId}/purse/universal`, {
        initialPurse: Number(initialPurse),
        reason: 'Wizard Step 3/4 Universal Purse application'
      });
      setSuccessMsg(res.message || 'Universal purse applied.');
      await refreshDetail(tournamentId);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not apply universal purse.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournamentId || !teamName.trim() || !teamAbbr.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.post('/teams', {
        tournamentId,
        name: teamName.trim(),
        abbreviation: teamAbbr.trim().toUpperCase(),
        color: teamColor,
        initialPurse:
          purseMode === 'INDIVIDUAL' && Number(teamIndividualPurse) > 0
            ? Number(teamIndividualPurse)
            : Number(initialPurse)
      });
      setTeamName('');
      setTeamAbbr('');
      setTeamIndividualPurse('');
      await refreshDetail(tournamentId);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error creating franchise.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournamentId || !playerName.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.post('/players', {
        tournamentId,
        fullName: playerName.trim(),
        playerCategory,
        role: playerRole,
        basePrice: Number(playerBasePrice),
        photoUrl: playerPhotoUrl.trim() || ''
      });
      setPlayerName('');
      setPlayerPhotoUrl('');
      await refreshDetail(tournamentId);
      setSuccessMsg(`Added player cleanly.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error adding player.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournamentId || !cfLabel.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.post(`/tournaments/${tournamentId}/custom-fields`, {
        label: cfLabel.trim(),
        fieldType: cfType,
        showInShowcase: cfShowcase,
        showInLiveAuction: cfLive,
        importFromExcel: true
      });
      setCfLabel('');
      await refreshDetail(tournamentId);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error creating custom field.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishTournament = async () => {
    if (!tournamentId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.post(`/tournaments/${tournamentId}/lifecycle`, {
        targetStatus: 'UPCOMING',
        reason: 'Published from Multi-Step Tournament Wizard'
      });
      router.push(`/tournaments/${tournamentId}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Tournament validation failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartLiveFromWizard = async () => {
    if (!tournamentId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res: any = await api.post(`/tournaments/${tournamentId}/start-live`, {});
      const targetAuctionId = res?.data?.auctionId || detailData?.auctions?.[0]?.id;
      if (targetAuctionId) {
        router.push(`/auctions/${targetAuctionId}/auctioneer`);
      } else {
        router.push(`/tournaments/${tournamentId}`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to start live auction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 6-Step Progress Stepper */}
      <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-4 shadow-xl">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isCurrent = step === s.num;
            const canClick = s.num <= 3 || Boolean(tournamentId);
            return (
              <button
                key={s.num}
                type="button"
                disabled={!canClick}
                onClick={() => {
                  if (canClick) setStep(s.num);
                }}
                className={`p-3 rounded-2xl border text-left transition-all flex items-center gap-2.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isCurrent
                    ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7] border-[#F0C56C]/80 shadow-md'
                    : step > s.num
                      ? 'bg-[#075C4C]/12 text-[#075C4C] border-[#075C4C]/35'
                      : 'bg-[#FFFDF7] text-[#6E3B1F] border-[#B77B28]/40 hover:bg-[#FFF3D6]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <span className="text-[9px] font-bold uppercase opacity-80 block">Step {s.num}</span>
                  <span className="text-xs font-black truncate block">{s.label}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#7A1014] border border-[#F0C56C]/60 text-xs font-bold text-[#FFF7E6] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#F0C56C]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-2xl bg-[#075C4C] border border-[#F0C56C]/60 text-xs font-bold text-[#FFFDF7] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#F0C56C]" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* STEP 1 — BASIC INFORMATION & BRANDING */}
      {step === 1 && (
        <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 md:p-8 shadow-xl space-y-5">
          <div>
            <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">Step 1: Basic Information &amp; Tournament Identity</h3>
            <p className="text-xs text-[#6E3B1F] mt-1">
              Each tournament keeps its own dedicated logo, banner, organizer branding, and public/private visibility.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Tournament Name *"
              placeholder="e.g., College Cricket League 2027"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Organizer / Association"
              placeholder="e.g., Goregaon Youth Sports"
              value={organizerName}
              onChange={(e) => setOrganizerName(e.target.value)}
            />
            <Input
              label="Season / Year"
              placeholder="2027"
              value={season}
              onChange={(e) => setSeason(e.target.value)}
            />
            <Input
              label="Venue / Location"
              placeholder="e.g., Wankhede Stadium, Mumbai"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
            <Input
              label="Start Date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              label="End Date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <Input
              label="Tournament Logo URL"
              placeholder="https://..."
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
            />
            <Input
              label="Banner Image URL"
              placeholder="https://..."
              value={bannerUrl}
              onChange={(e) => setBannerUrl(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#6E3B1F] mb-1.5">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Overview shown on the tournament hub and public listing..."
              className="w-full rounded-xl border border-[#B77B28]/50 bg-[#FFFDF7] px-3.5 py-2.5 text-sm text-[#452016] placeholder-[#9B6B46] focus:outline-none focus:ring-2 focus:ring-[#8D1619]"
            />
          </div>

          {/* Visibility Toggle */}
          <div className="p-4 rounded-2xl bg-[#FFFDF7]/90 border border-[#B77B28]/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-black text-[#452016] block">Tournament Public Visibility</span>
              <span className="text-xs text-[#6E3B1F]">
                Public tournaments appear in the AuctionOS Guest Directory once published. Private tournaments require authentication.
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border cursor-pointer ${
                  isPublic ? 'bg-[#075C4C] text-[#FFFDF7] border-[#F0C56C]/60' : 'bg-[#FFFDF7] text-[#6E3B1F] border-[#B77B28]/45'
                }`}
              >
                <Globe className="w-3.5 h-3.5" /> Public
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border cursor-pointer ${
                  !isPublic ? 'bg-[#4A0B0F] text-[#F0C56C] border-[#B77B28]' : 'bg-[#FFFDF7] text-[#6E3B1F] border-[#B77B28]/45'
                }`}
              >
                <Lock className="w-3.5 h-3.5" /> Private / Invitation Only
              </button>
            </div>
          </div>

          {/* Multi-Category Event Structure Mode */}
          {!tournamentId && (
            <div className="p-4 rounded-2xl bg-[#FFFDF7]/90 border border-[#B77B28]/45 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black text-[#452016] block">Event &amp; Auction Structure</span>
                  <span className="text-xs text-[#6E3B1F]">
                    Run a single standalone auction, or create a Main Event Series with isolated Category Auctions (e.g., Legends, Men&apos;s, Women&apos;s).
                  </span>
                </div>
                <div className="flex gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setIsEventSeries(false)}
                    className={`px-3 py-2 rounded-xl text-xs font-black border cursor-pointer ${
                      !isEventSeries ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7] border-[#F0C56C]/70' : 'bg-[#FFFDF7] text-[#6E3B1F] border-[#B77B28]/45'
                    }`}
                  >
                    Single Auction
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEventSeries(true)}
                    className={`px-3 py-2 rounded-xl text-xs font-black border cursor-pointer ${
                      isEventSeries ? 'bg-gradient-to-b from-[#C92328] to-[#8D1619] text-[#FFFDF7] border-[#F0C56C]/70' : 'bg-[#FFFDF7] text-[#6E3B1F] border-[#B77B28]/45'
                    }`}
                  >
                    Multi-Category Event Series
                  </button>
                </div>
              </div>

              {isEventSeries && (
                <div className="space-y-2.5 pt-3 border-t border-[#B77B28]/35">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#452016]">
                      Isolated Category Auctions ({categoryAuctions.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setCategoryAuctions([...categoryAuctions, { label: '', scheduledAt: '' }])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF3D6] hover:bg-[#F4D79D] text-[#8D1619] border border-[#B77B28]/45 text-xs font-black cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Category
                    </button>
                  </div>

                  {categoryAuctions.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[#FFFDF7] p-2.5 rounded-xl border border-[#B77B28]/40">
                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) => {
                            const next = [...categoryAuctions];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setCategoryAuctions(next);
                          }}
                          placeholder="Category Auction Title (e.g. Legends Auction)"
                          className="w-full px-3 py-2 rounded-lg border border-[#B77B28]/40 bg-white text-xs font-bold text-[#452016]"
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <input
                          type="datetime-local"
                          value={row.scheduledAt}
                          onChange={(e) => {
                            const next = [...categoryAuctions];
                            next[idx] = { ...next[idx], scheduledAt: e.target.value };
                            setCategoryAuctions(next);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-[#B77B28]/40 bg-white text-xs font-medium text-[#452016]"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {categoryAuctions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setCategoryAuctions(categoryAuctions.filter((_, i) => i !== idx))}
                            className="p-2 text-[#8D1619] hover:bg-[#8D1619]/10 rounded-lg cursor-pointer"
                            title="Remove Category Auction"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="primary" disabled={saving} onClick={() => persistSteps1to3(2)} icon={<ArrowRight className="w-4 h-4" />}>
              {saving ? 'Saving...' : 'Save & Continue to Categories'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2 — SPORTS & CATEGORIES */}
      {step === 2 && (
        <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 md:p-8 shadow-xl space-y-6">
          <div>
            <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">Step 2: Sport Selection &amp; Dynamic Auction Categories</h3>
            <p className="text-xs text-[#6E3B1F] mt-1">
              Cricket is fully active. Enable, disable, rename, or add categories specific to this tournament (not fixed to 3 categories).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { id: 'Cricket', active: true, note: 'Full Bidding, Stats & Posters' },
              { id: 'Football', active: false, note: 'Architecture Ready (Future Expansion)' },
              { id: 'Kabaddi', active: false, note: 'Architecture Ready (Future Expansion)' }
            ].map((sp) => (
              <button
                key={sp.id}
                type="button"
                disabled={!sp.active}
                onClick={() => setSport(sp.id)}
                className={`p-4 rounded-2xl border text-left transition-all ${
                  sport === sp.id
                    ? 'bg-[#FFF3D6] border-[#8D1619] ring-1 ring-[#8D1619]/30 shadow-xs'
                    : sp.active
                      ? 'bg-[#FFFDF7] border-[#B77B28]/45 hover:bg-[#FFF3D6]'
                      : 'bg-[#FFFDF7]/60 border-[#B77B28]/30 opacity-55 cursor-not-allowed'
                }`}
              >
                <div className="text-sm font-black text-[#452016]">{sp.id}</div>
                <div className="text-[11px] text-[#6E3B1F] mt-0.5">{sp.note}</div>
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-black uppercase tracking-wider text-[#6E3B1F]">
              Configured Categories ({categories.filter((c) => c.enabled).length} enabled)
            </h4>
            {categories.map((cat, idx) => (
              <div
                key={cat.key}
                className="p-3.5 rounded-2xl border border-[#B77B28]/45 bg-[#FFFDF7] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={cat.enabled}
                    onChange={(e) => {
                      const next = [...categories];
                      next[idx] = { ...cat, enabled: e.target.checked };
                      setCategories(next);
                    }}
                    className="w-4 h-4 accent-[#8D1619]"
                  />
                  <input
                    type="text"
                    value={cat.label}
                    onChange={(e) => {
                      const next = [...categories];
                      next[idx] = { ...cat, label: e.target.value };
                      setCategories(next);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#B77B28]/45 bg-white text-xs font-bold text-[#452016]"
                  />
                  <span className="text-[10px] font-mono text-[#6E3B1F]">{cat.key}</span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-[#6E3B1F] font-bold">Min Base ₹</label>
                  <input
                    type="number"
                    value={cat.basePriceMin || 1000}
                    onChange={(e) => {
                      const next = [...categories];
                      next[idx] = { ...cat, basePriceMin: Number(e.target.value) || 0 };
                      setCategories(next);
                    }}
                    className="w-24 px-2.5 py-1.5 rounded-xl border border-[#B77B28]/45 bg-white text-xs font-bold text-[#452016]"
                  />
                  {categories.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCategories(categories.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded-lg text-[#8D1619] hover:bg-[#8D1619]/10 cursor-pointer"
                      title="Remove category"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            <div className="flex gap-2 pt-2">
              <input
                type="text"
                placeholder="Add new category (e.g., U19 Icons, Uncapped)..."
                value={newCatLabel}
                onChange={(e) => setNewCatLabel(e.target.value)}
                className="flex-1 rounded-xl border border-[#B77B28]/50 bg-[#FFFDF7] text-[#452016] px-3.5 py-2 text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={handleAddCategory} icon={<Plus className="w-4 h-4" />}>
                Add Category
              </Button>
            </div>
          </div>

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(1)} icon={<ArrowLeft className="w-4 h-4" />}>
              Back
            </Button>
            <Button variant="primary" disabled={saving} onClick={() => persistSteps1to3(3)} icon={<ArrowRight className="w-4 h-4" />}>
              {saving ? 'Saving...' : 'Save & Continue to Purse & Rules'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3 — AUCTION & UNIVERSAL PURSE CONFIGURATION */}
      {step === 3 && (
        <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 md:p-8 shadow-xl space-y-6">
          <div>
            <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">Step 3: Universal Purse &amp; Auction Rules Configuration</h3>
            <p className="text-xs text-[#6E3B1F] mt-1">
              Configure purse allocation mode, squad limits, bid increment engine, and live countdown behavior.
            </p>
          </div>

          {/* Purse Mode Selector */}
          <div className="space-y-3">
            <label className="block text-xs font-black uppercase tracking-wider text-[#6E3B1F]">
              Purse Allocation Mode
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { key: 'UNIVERSAL', title: 'Mode A — Universal Purse', desc: 'Every participating franchise automatically receives the exact same initial purse.' },
                { key: 'INDIVIDUAL', title: 'Mode B — Individual Purse', desc: 'Specify distinct custom budgets per franchise during team setup.' },
                { key: 'IMPORTED', title: 'Mode C — Imported Excel Purse', desc: 'Use initial purse values supplied in Franchise Excel upload.' }
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setPurseMode(m.key as any)}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    purseMode === m.key ? 'bg-[#FFF3D6] border-[#8D1619] ring-1 ring-[#8D1619]/30 shadow-xs' : 'bg-[#FFFDF7] border-[#B77B28]/45'
                  }`}
                >
                  <div className="text-xs font-black text-[#452016]">{m.title}</div>
                  <div className="text-[11px] text-[#6E3B1F] mt-1">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Input
              label="Universal Initial Purse (₹)"
              type="number"
              value={initialPurse}
              onChange={(e) => setInitialPurse(Number(e.target.value) || 0)}
            />
            <Input
              label="Min Squad Size"
              type="number"
              value={minSquadSize}
              onChange={(e) => setMinSquadSize(Number(e.target.value) || 1)}
            />
            <Input
              label="Max Squad Size"
              type="number"
              value={maxSquadSize}
              onChange={(e) => setMaxSquadSize(Number(e.target.value) || 1)}
            />
            <Input
              label="Minimum Base Price (₹)"
              type="number"
              value={minBasePrice}
              onChange={(e) => setMinBasePrice(Math.max(0, Number(e.target.value) || 0))}
            />
            <Input
              label="Lot Timer (seconds)"
              type="number"
              value={countdownSeconds}
              onChange={(e) => setCountdownSeconds(Number(e.target.value) || 15)}
            />
            <Select
              label="Auction Format"
              value={auctionFormat}
              onChange={(e) => setAuctionFormat(e.target.value)}
              options={[
                { label: 'Hybrid (Live Host + Owners)', value: 'HYBRID' },
                { label: 'Offline Stage (Host Controlled)', value: 'OFFLINE' },
                { label: 'Online Sync', value: 'ONLINE' }
              ]}
            />
            <Select
              label="Bid Increment Rule"
              value={incrementType}
              onChange={(e) => setIncrementType(e.target.value)}
              options={[
                { label: 'Dynamic Price Tiers', value: 'PRICE_TIER' },
                { label: 'Fixed Increment Step', value: 'FIXED' }
              ]}
            />
            <Input
              label="Default Increment Step (₹)"
              type="number"
              value={fixedIncrement}
              onChange={(e) => setFixedIncrement(Number(e.target.value) || DEFAULT_FIXED_BID_INCREMENT)}
            />
            <Select
              label="Player Ordering"
              value={playerOrderMode}
              onChange={(e) => setPlayerOrderMode(e.target.value)}
              options={[
                { label: 'By Category Sequence', value: 'CATEGORY_SEQUENCE' },
                { label: 'Base Price High to Low', value: 'BASE_PRICE_DESC' },
                { label: 'Random / Shuffled Draw', value: 'SHUFFLED' }
              ]}
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#452016] cursor-pointer">
            <input
              type="checkbox"
              checked={allowUnsoldRound}
              onChange={(e) => setAllowUnsoldRound(e.target.checked)}
              className="w-4 h-4 accent-[#8D1619]"
            />
            <span>Enable Accelerated / Unsold Player Re-Auction Round</span>
          </label>

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(2)} icon={<ArrowLeft className="w-4 h-4" />}>
              Back
            </Button>
            <Button variant="primary" disabled={saving} onClick={() => persistSteps1to3(4)} icon={<ArrowRight className="w-4 h-4" />}>
              {saving ? 'Saving...' : 'Save & Setup Franchises'}
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4 — FRANCHISE SETUP (MANUAL + EXCEL IMPORT + UNIVERSAL PURSE SYNC) */}
      {step === 4 && tournamentId && (
        <div className="space-y-6">
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 shadow-xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">Step 4: Franchise Setup ({detailData?.teams?.length || 0} Registered)</h3>
                <p className="text-xs text-[#6E3B1F]">
                  Add franchises manually or upload the Franchise Excel workbook below.
                </p>
              </div>
              {detailData?.teams?.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleApplyUniversalPurseToTeams}
                  icon={<Wallet className="w-3.5 h-3.5 text-[#075C4C]" />}
                >
                  Apply ₹{Number(initialPurse).toLocaleString()} Universal Purse To All
                </Button>
              )}
            </div>

            <form onSubmit={handleQuickAddTeam} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end p-4 rounded-2xl bg-[#FFFDF7]/90 border border-[#B77B28]/45">
              <div className="sm:col-span-2">
                <Input label="Franchise Name *" placeholder="Mumbai Strikers" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
              </div>
              <Input label="Short Code *" placeholder="MBS" value={teamAbbr} onChange={(e) => setTeamAbbr(e.target.value.toUpperCase().slice(0, 5))} />
              <Input
                label={purseMode === 'INDIVIDUAL' ? 'Custom Purse (₹)' : `Purse (Default ₹${initialPurse})`}
                type="number"
                placeholder={String(initialPurse)}
                value={teamIndividualPurse}
                onChange={(e) => setTeamIndividualPurse(e.target.value)}
              />
              <Button type="submit" variant="primary" size="md" disabled={saving || !teamName || !teamAbbr} icon={<Plus className="w-4 h-4" />}>
                Add Team
              </Button>
            </form>

            {detailData?.teams?.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {detailData.teams.map((t: any) => (
                  <div key={t.id} className="p-3.5 rounded-2xl border border-[#B77B28]/45 bg-[#FFFDF7] flex items-center justify-between">
                    <div>
                      <span className="text-xs font-black text-[#452016] block">{t.name}</span>
                      <span className="text-[11px] font-mono text-[#6E3B1F]">{t.abbreviation}</span>
                    </div>
                    <span className="text-sm font-black text-[#075C4C] tabular-nums">
                      ₹{Number(t.initialPurse).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <TournamentImportCentre
            tournamentId={tournamentId}
            initialMode="FRANCHISE"
            onImportComplete={() => refreshDetail(tournamentId)}
          />

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(3)} icon={<ArrowLeft className="w-4 h-4" />}>
              Back
            </Button>
            <Button variant="primary" onClick={() => setStep(5)} icon={<ArrowRight className="w-4 h-4" />}>
              Continue to Players &amp; Custom Fields
            </Button>
          </div>
        </div>
      )}

      {/* STEP 5 — PLAYER POOL & CUSTOM FIELDS */}
      {step === 5 && tournamentId && (
        <div className="space-y-6">
          {/* Tournament Custom Fields Builder */}
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 shadow-xl space-y-4">
            <div>
              <h3 className="font-display text-lg font-black uppercase tracking-wide text-[#452016] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#B77B28]" />
                <span>Tournament Custom Player Statements &amp; Showcase Fields (Optional)</span>
              </h3>
              <p className="text-xs text-[#6E3B1F] mt-0.5">
                Define tournament-scoped custom fields (e.g., Previous Championship, Strength Highlights, Auctioneer Notes) importable cleanly from Excel.
              </p>
            </div>

            <form onSubmit={handleCreateCustomField} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end p-4 rounded-2xl bg-[#FFFDF7]/90 border border-[#B77B28]/45">
              <Input label="Field Label" placeholder="e.g., Captaincy Record" value={cfLabel} onChange={(e) => setCfLabel(e.target.value)} />
              <Select
                label="Field Type"
                value={cfType}
                onChange={(e) => setCfType(e.target.value)}
                options={[
                  { label: 'Short Text', value: 'SHORT_TEXT' },
                  { label: 'Long Text', value: 'LONG_TEXT' },
                  { label: 'Number', value: 'NUMBER' },
                  { label: 'Date', value: 'DATE' },
                  { label: 'Yes / No (Boolean)', value: 'BOOLEAN' },
                  { label: 'Single Select', value: 'SINGLE_SELECT' }
                ]}
              />
              <div className="flex flex-col gap-1.5 text-xs font-bold text-[#452016] pb-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={cfShowcase} onChange={(e) => setCfShowcase(e.target.checked)} className="accent-[#8D1619]" />
                  <span>Show in Player Showcase</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={cfLive} onChange={(e) => setCfLive(e.target.checked)} className="accent-[#8D1619]" />
                  <span>Show on Live Stage</span>
                </label>
              </div>
              <Button type="submit" variant="outline" size="md" disabled={saving || !cfLabel.trim()} icon={<Plus className="w-4 h-4" />}>
                Add Custom Field
              </Button>
            </form>

            {detailData?.customFields?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {detailData.customFields.map((cf: any) => (
                  <span key={cf.id} className="px-3 py-1.5 rounded-xl bg-[#FFF3D6] border border-[#B77B28]/50 text-xs font-bold text-[#452016]">
                    {cf.label} ({cf.fieldKey}) • {cf.fieldType}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Quick Add Single Player */}
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 shadow-xl space-y-4">
            <h3 className="font-display text-lg font-black uppercase tracking-wide text-[#452016]">
              Quick Add Player ({detailData?._count?.players || 0} Total in Pool)
            </h3>
            <form onSubmit={handleQuickAddPlayer} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
              <div className="sm:col-span-2">
                <Input label="Player Name *" placeholder="e.g., Rohit Sharma" value={playerName} onChange={(e) => setPlayerName(e.target.value)} />
              </div>
              <Select
                label="Category"
                value={playerCategory}
                onChange={(e) => setPlayerCategory(e.target.value)}
                options={categories.filter((c) => c.enabled).map((c) => ({ label: c.label, value: c.label }))}
              />
              <Select
                label="Role"
                value={playerRole}
                onChange={(e) => setPlayerRole(e.target.value)}
                options={[
                  { label: 'All Rounder', value: 'ALL_ROUNDER' },
                  { label: 'Batsman', value: 'BATSMAN' },
                  { label: 'Bowler', value: 'BOWLER' },
                  { label: 'Wicket Keeper', value: 'WICKET_KEEPER' }
                ]}
              />
              <Button type="submit" variant="primary" size="md" disabled={saving || !playerName.trim()} icon={<Plus className="w-4 h-4" />}>
                Add Player
              </Button>
            </form>
          </div>

          <TournamentImportCentre
            tournamentId={tournamentId}
            initialMode="PLAYER"
            onImportComplete={() => refreshDetail(tournamentId)}
          />

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setStep(4)} icon={<ArrowLeft className="w-4 h-4" />}>
              Back
            </Button>
            <Button variant="primary" onClick={() => setStep(6)} icon={<ArrowRight className="w-4 h-4" />}>
              Review &amp; Publish
            </Button>
          </div>
        </div>
      )}

      {/* STEP 6 — REVIEW & PUBLISH */}
      {step === 6 && tournamentId && (
        <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 p-6 md:p-8 shadow-xl space-y-6">
          <div>
            <h3 className="font-display text-xl font-black uppercase tracking-wide text-[#452016]">Step 6: Tournament Readiness Validation &amp; Publish</h3>
            <p className="text-xs text-[#6E3B1F] mt-1">
              Verify all required setup checks pass before moving your tournament from DRAFT to UPCOMING.
            </p>
          </div>

          <div className="space-y-2.5">
            {(detailData?.validation?.checks || []).map((c: any) => (
              <div
                key={c.key}
                className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-bold ${
                  c.passed
                    ? 'bg-[#075C4C]/10 border-[#075C4C]/35 text-[#075C4C]'
                    : c.required
                      ? 'bg-[#8D1619]/10 border-[#8D1619]/35 text-[#8D1619]'
                      : 'bg-[#FFF3D6] border-[#B77B28]/45 text-[#9A5B13]'
                }`}
              >
                <span className="flex items-center gap-2">
                  {c.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-[#075C4C]" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-[#8D1619]" />
                  )}
                  <span>{c.label}</span>
                </span>
                <span className="uppercase text-[10px]">
                  {c.passed ? 'Ready' : c.required ? 'Required Before Publish' : 'Recommended'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-between gap-3 pt-2">
            <Button variant="outline" onClick={() => setStep(5)} icon={<ArrowLeft className="w-4 h-4" />}>
              Back
            </Button>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => router.push(`/tournaments/${tournamentId}`)}>
                Keep as Draft &amp; Open Hub
              </Button>
              <Button
                variant="primary"
                disabled={saving || !detailData?.validation?.isReadyToPublish}
                onClick={handlePublishTournament}
                icon={<Rocket className="w-4 h-4" />}
              >
                {saving ? 'Publishing...' : 'Publish Tournament (UPCOMING)'}
              </Button>
              <Button
                variant="primary"
                disabled={saving || !detailData?.validation?.isReadyToPublish}
                onClick={handleStartLiveFromWizard}
                icon={<Sparkles className="w-4 h-4" />}
              >
                {saving ? 'Starting...' : 'Start Live Auction'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
