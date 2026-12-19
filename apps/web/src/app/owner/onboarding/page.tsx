'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { TeamShield } from '@/components/ui/TeamShield';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { RoyalStageBackdrop } from '@/components/ui/RoyalPrimitives';
import {
  Shield,
  ShieldCheck,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  LogOut,
  Users,
  Wallet,
  Sparkles,
  XCircle
} from 'lucide-react';

export default function OwnerOnboardingPage() {
  const router = useRouter();
  const { user, token, setAuth, logout } = useAuthStore();

  const [loading, setLoading] = useState(true);
  const [statusData, setStatusData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Step 1: Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submittingPassword, setSubmittingPassword] = useState(false);

  // Step 2: Franchise Selection State
  const [submittingTeamId, setSubmittingTeamId] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      setError(null);
      const res: any = await api.get('/owner-onboarding/my-status');
      if (res.success && res.data) {
        setStatusData(res.data);

        // Keep authStore synchronized with authoritative server membership state
        if (token && res.data.user) {
          setAuth(
            {
              ...(user || res.data.user),
              ...res.data.user,
              teams: res.data.approvedTeams || [],
              allMemberships: res.data.memberships || []
            },
            token
          );
        }

        // If password already changed AND exactly 1 approved franchise -> go straight to Command Center
        if (
          !res.data.user?.mustChangePassword &&
          Array.isArray(res.data.approvedTeams) &&
          res.data.approvedTeams.length === 1
        ) {
          const team = res.data.approvedTeams[0];
          const targetAuctionId = team.auctionId || res.data.tournament?.auctions?.[0]?.id;
          if (targetAuctionId) {
            router.replace(`/auctions/${targetAuctionId}/owner?teamId=${team.teamId}`);
          }
        }
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load onboarding status.');
    } finally {
      setLoading(false);
    }
  }, [token, router]);

  useEffect(() => {
    if (!token) return;
    if (user && user.role !== 'TEAM_OWNER') {
      router.replace('/dashboard');
      return;
    }
    fetchStatus();
  }, [token, user?.role, fetchStatus, router]);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (newPassword.length < 8) {
      setError('Personal password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Your new personal password must be different from the temporary password.');
      return;
    }

    setSubmittingPassword(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Personal password saved! Proceeding to franchise verification...');
      await fetchStatus();
    } catch (err: any) {
      setError(err.message || 'Failed to update password.');
    } finally {
      setSubmittingPassword(false);
    }
  };

  const handleSelectFranchise = async (teamId: string) => {
    setError(null);
    setSuccessMsg(null);
    setSubmittingTeamId(teamId);
    try {
      const res: any = await api.post('/owner-onboarding/select-franchise', { teamId });
      setSuccessMsg(res.message || 'Franchise selection submitted for host approval.');
      await fetchStatus();
    } catch (err: any) {
      setError(err.message || 'Unable to select franchise.');
    } finally {
      setSubmittingTeamId(null);
    }
  };

  const handleLogout = () => {
    logout();
    router.replace('/owner/login');
  };

  if (loading) {
    return (
      <div className="min-h-screen royal-stage-bg text-royal-cream flex items-center justify-center">
        <RoyalStageBackdrop />
        <div className="relative z-10 parchment-surface px-7 py-5 rounded-3xl flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-royal-gold border-t-royal-red rounded-full animate-spin" />
          <p className="text-xs font-bold text-royal-brown">Verifying Franchise Owner Session...</p>
        </div>
      </div>
    );
  }

  const mustChangePassword = !!statusData?.user?.mustChangePassword;
  const approvedTeams: any[] = statusData?.approvedTeams || [];
  const memberships: any[] = statusData?.memberships || [];
  const pendingMembership = memberships.find((m) => m.status === 'PENDING_APPROVAL');
  const rejectedOrRevoked = memberships.find(
    (m) => m.status === 'REJECTED' || m.status === 'REVOKED'
  );
  const franchises: any[] = statusData?.franchises || [];
  const tournament = statusData?.tournament;

  return (
    <div className="min-h-screen royal-stage-bg text-royal-brown flex flex-col justify-between relative overflow-x-hidden">
      <RoyalStageBackdrop />

      {/* Top Header */}
      <header className="relative z-10 royal-burgundy-bar">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <AuctionOSLogo variant="color" size="sm" />
            <div className="border-l border-royal-gold/40 pl-3 min-w-0">
              <span className="font-black text-xs tracking-wider uppercase text-royal-antique block leading-none">
                OWNER PORTAL
              </span>
              <span className="text-[10px] font-bold text-royal-parchment/90 uppercase tracking-wider truncate block">
                {statusData?.user?.fullName || user?.fullName} ({statusData?.user?.email || user?.email})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link href="/" className="text-xs font-bold text-royal-parchment hover:text-royal-cream px-3 py-1.5">
              Public Hub
            </Link>
            <button
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-royal-maroon hover:bg-royal-red border border-royal-gold/60 text-xs font-bold text-royal-cream flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Progress Stepper */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 parchment-surface p-3.5 rounded-2xl text-xs">
          <div
            className={`p-3 rounded-xl flex items-center gap-2.5 border ${
              mustChangePassword
                ? 'bg-royal-maroon text-royal-softCream border-royal-gold shadow-sm'
                : 'bg-royal-emerald/15 border-royal-emerald/45 text-royal-forest'
            }`}
          >
            {mustChangePassword ? (
              <KeyRound className="w-4 h-4 text-royal-antique shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-royal-emerald shrink-0" />
            )}
            <div>
              <span className="text-[10px] font-black uppercase block opacity-75">Step 1</span>
              <span className="font-bold">Personal Password</span>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl flex items-center gap-2.5 border ${
              !mustChangePassword && !pendingMembership && approvedTeams.length === 0
                ? 'bg-royal-maroon text-royal-softCream border-royal-gold shadow-sm'
                : pendingMembership || approvedTeams.length > 0
                ? 'bg-royal-emerald/15 border-royal-emerald/45 text-royal-forest'
                : 'bg-royal-softCream border-royal-borderGold/50 text-admin-muted'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <div>
              <span className="text-[10px] font-black uppercase block opacity-75">Step 2</span>
              <span className="font-bold">Select Franchise</span>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl flex items-center gap-2.5 border ${
              approvedTeams.length > 0
                ? 'bg-royal-emerald/15 border-royal-emerald text-royal-forest'
                : pendingMembership
                ? 'bg-amber-100 border-royal-gold text-royal-brown'
                : 'bg-royal-softCream border-royal-borderGold/50 text-admin-muted'
            }`}
          >
            {approvedTeams.length > 0 ? (
              <ShieldCheck className="w-4 h-4 text-royal-emerald shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-royal-warning shrink-0" />
            )}
            <div>
              <span className="text-[10px] font-black uppercase block opacity-75">Step 3</span>
              <span className="font-bold">
                {approvedTeams.length > 0 ? 'Approved Access' : 'Host Approval'}
              </span>
            </div>
          </div>
        </div>

        {/* Feedback Banners */}
        {error && (
          <div className="p-4 rounded-2xl bg-red-100 border border-royal-red text-royal-maroon text-xs font-bold flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-royal-red shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-100 border border-royal-emerald text-royal-forest text-xs font-bold flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-royal-emerald shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* STEP 1: MANDATORY TEMPORARY PASSWORD CHANGE */}
        {mustChangePassword && (
          <div className="max-w-lg mx-auto parchment-surface border-2 border-royal-gold rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-royal-gold/25 border border-royal-borderGold text-[10px] font-black uppercase tracking-wider text-royal-brown">
                <Lock className="w-3 h-3" />
                <span>First Login Security Step</span>
              </div>
              <h1 className="text-2xl font-black text-royal-brown">Change Temporary Password</h1>
              <p className="text-xs text-admin-muted">
                For security, replace the temporary password provided by your tournament host with a private personal password (minimum 8 characters).
              </p>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-royal-brown block mb-1.5">
                  Temporary Password (From Host)
                </label>
                <div className="relative">
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter temporary password"
                    className="w-full px-4 py-3 bg-royal-softCream border border-royal-borderGold/80 rounded-xl text-sm text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:border-royal-gold focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-royal-brown block mb-1.5">
                  New Personal Password
                </label>
                <div className="relative">
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full px-4 py-3 bg-royal-softCream border border-royal-borderGold/80 rounded-xl text-sm text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:border-royal-gold focus:bg-white pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords(!showPasswords)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-admin-muted hover:text-royal-brown"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-royal-brown block mb-1.5">
                  Confirm Personal Password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new personal password"
                  className="w-full px-4 py-3 bg-royal-softCream border border-royal-borderGold/80 rounded-xl text-sm text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:border-royal-gold focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={submittingPassword}
                className="w-full py-3.5 bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream border border-royal-gold font-black text-xs uppercase tracking-wider rounded-xl shadow-lg flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submittingPassword ? 'Updating Password...' : 'Save Personal Password & Continue'}
                </span>
              </button>
            </form>
          </div>
        )}

        {/* STEP 2A: MULTIPLE APPROVED FRANCHISES WORKSPACE SELECTOR */}
        {!mustChangePassword && approvedTeams.length > 1 && (
          <div className="parchment-surface border-2 border-royal-gold rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div>
              <h2 className="text-2xl font-black text-royal-brown">Select Approved Franchise Workspace</h2>
              <p className="text-xs text-admin-muted mt-1">
                Your account is approved to manage multiple franchises. Choose a Command Center to enter.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {approvedTeams.map((team: any) => {
                const targetAuctionId = team.auctionId || tournament?.auctions?.[0]?.id || null;

                return (
                  <button
                    key={team.teamId}
                    disabled={!targetAuctionId}
                    onClick={() => {
                      if (targetAuctionId) {
                        router.push(`/auctions/${targetAuctionId}/owner?teamId=${team.teamId}`);
                      }
                    }}
                    className="p-5 rounded-2xl bg-royal-softCream hover:bg-white border border-royal-borderGold/70 hover:border-royal-red flex items-center justify-between gap-4 text-left transition-all group shadow-xs"
                  >
                    <div className="flex items-center gap-3.5">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        name={team.teamName}
                        color={team.color}
                        logoUrl={(team as any).logoUrl}
                        size="md"
                      />
                      <div>
                        <span className="font-black text-base text-royal-brown block group-hover:text-royal-red">
                          {team.teamName}
                        </span>
                        <span className="text-[11px] text-admin-muted">
                          {team.tournamentName || tournament?.name} • {team.role}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-royal-red group-hover:translate-x-1 transition-transform" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2B: PENDING HOST APPROVAL VIEW */}
        {!mustChangePassword && approvedTeams.length === 0 && pendingMembership && (
          <div className="max-w-xl mx-auto parchment-surface border-2 border-royal-gold rounded-3xl p-7 shadow-2xl text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 border border-royal-gold flex items-center justify-center">
              <Clock className="w-8 h-8 text-royal-warning animate-pulse" />
            </div>

            <div className="space-y-2">
              <span className="px-3 py-1 rounded-full bg-royal-gold/25 text-royal-brown border border-royal-borderGold text-[10px] font-black uppercase tracking-widest inline-block">
                PENDING_APPROVAL
              </span>
              <h2 className="text-2xl font-black text-royal-brown">Awaiting Host Approval</h2>
              <p className="text-xs sm:text-sm text-admin-muted leading-relaxed">
                Your franchise selection request for{' '}
                <strong className="text-royal-brown">{pendingMembership.teamName}</strong> (
                {pendingMembership.abbreviation}) has been submitted. The Tournament Host will review and approve your workspace access shortly.
              </p>
            </div>

            <div className="bg-royal-softCream rounded-2xl border border-royal-borderGold/70 p-4 flex items-center justify-center gap-3.5">
              <TeamShield
                abbreviation={pendingMembership.abbreviation}
                name={pendingMembership.teamName}
                color={pendingMembership.color}
                logoUrl={(pendingMembership as any).logoUrl}
                size="md"
              />
              <div className="text-left">
                <span className="font-black text-royal-brown text-sm block">
                  {pendingMembership.teamName}
                </span>
                <span className="text-[11px] text-admin-muted">
                  {tournament?.name || 'Authorized Tournament'}
                </span>
              </div>
            </div>

            <button
              onClick={fetchStatus}
              className="px-6 py-3 btn-royal-crimson font-black text-xs uppercase tracking-wider rounded-xl inline-flex items-center gap-2 shadow-lg transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Check Approval Status</span>
            </button>
          </div>
        )}

        {/* STEP 2C: FRANCHISE SELECTION CARDS */}
        {!mustChangePassword && approvedTeams.length === 0 && !pendingMembership && (
          <div className="space-y-5">
            {rejectedOrRevoked && (
              <div className="p-4 rounded-2xl bg-red-100 border border-royal-red text-royal-maroon text-xs flex items-center gap-3">
                <XCircle className="w-5 h-5 text-royal-red shrink-0" />
                <div>
                  <span className="font-black uppercase block">
                    Previous Assignment {rejectedOrRevoked.status}: {rejectedOrRevoked.teamName}
                  </span>
                  <span className="text-royal-brown/80">
                    Your previous franchise claim was {rejectedOrRevoked.status.toLowerCase()} by the host. Please select an available franchise below or contact the host.
                  </span>
                </div>
              </div>
            )}

            <div className="parchment-surface border-2 border-royal-gold rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-royal-borderGold/50">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-royal-red flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-royal-gold" />
                    <span>{tournament?.name || 'Authorized Tournament'}</span>
                  </span>
                  <h2 className="text-2xl font-black text-royal-brown mt-1">
                    Select Your Franchise
                  </h2>
                  <p className="text-xs text-admin-muted mt-0.5">
                    Choose an available franchise below. Your selection will be sent to the Tournament Host for final approval.
                  </p>
                </div>

                <button
                  onClick={fetchStatus}
                  className="px-3.5 py-2 bg-royal-softCream hover:bg-white border border-royal-borderGold rounded-xl text-xs font-bold text-royal-brown flex items-center gap-1.5 self-start sm:self-auto"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Availability</span>
                </button>
              </div>

              {franchises.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {franchises.map((f: any) => {
                    const isAvailable =
                      f.availability === 'AVAILABLE' || f.availability === 'MULTI_OWNER_AVAILABLE';
                    const isClaimed = f.availability === 'CLAIMED';

                    return (
                      <div
                        key={f.id}
                        className={`rounded-2xl p-5 border flex flex-col justify-between space-y-4 transition-all ${
                          isAvailable
                            ? 'bg-royal-softCream border-royal-borderGold hover:border-royal-red shadow-xs'
                            : 'bg-royal-cream/55 border-royal-borderGold/40 opacity-70'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <TeamShield
                              abbreviation={f.abbreviation}
                              name={f.name}
                              color={f.color}
                              logoUrl={(f as any).logoUrl}
                              size="md"
                            />
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                                f.availability === 'AVAILABLE'
                                  ? 'bg-emerald-100 text-royal-forest border-emerald-400'
                                  : f.availability === 'MULTI_OWNER_AVAILABLE'
                                  ? 'bg-royal-gold/25 text-royal-brown border-royal-borderGold'
                                  : 'bg-royal-parchment/70 text-admin-muted border-royal-borderGold/50'
                              }`}
                            >
                              {f.availability === 'AVAILABLE'
                                ? 'Available'
                                : f.availability === 'MULTI_OWNER_AVAILABLE'
                                ? 'Co-Owner Open'
                                : 'Claimed'}
                            </span>
                          </div>

                          <div>
                            <h3 className="font-black text-base text-royal-brown">{f.name}</h3>
                            <span className="text-[11px] font-mono text-admin-muted">
                              Code: {f.abbreviation}
                            </span>
                          </div>

                          <div className="p-2.5 rounded-xl bg-white/80 border border-royal-borderGold/50 flex items-center justify-between text-xs">
                            <span className="text-[10px] font-bold text-admin-muted uppercase flex items-center gap-1">
                              <Wallet className="w-3 h-3 text-royal-gold" />
                              <span>Purse</span>
                            </span>
                            <span className="font-black text-royal-emerald tabular-nums">
                              ₹{Number(f.initialPurse || 50000).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <button
                          disabled={!isAvailable || submittingTeamId === f.id}
                          onClick={() => handleSelectFranchise(f.id)}
                          className={`w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                            isClaimed
                              ? 'bg-royal-parchment/60 text-admin-muted cursor-not-allowed border border-royal-borderGold/40'
                              : 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-md hover:brightness-110 cursor-pointer disabled:opacity-50'
                          }`}
                        >
                          {submittingTeamId === f.id
                            ? 'Submitting...'
                            : isClaimed
                            ? 'Unavailable'
                            : 'Select Franchise'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-admin-muted bg-royal-softCream rounded-2xl border border-royal-borderGold/50">
                  No tournament franchises are configured for your account yet. Please contact the Tournament Host.
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
