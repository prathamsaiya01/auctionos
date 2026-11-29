'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { TeamShield } from '@/components/ui/TeamShield';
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
          const targetAuctionId =
            team.auctionId ||
            res.data.tournament?.auctions?.[0]?.id ||
            '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';
          router.replace(`/auctions/${targetAuctionId}/owner`);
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
      <div className="min-h-screen bg-[#06152F] text-white flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-[#1677FF] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-[#AFC4E4]">Verifying Franchise Owner Session...</p>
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
    <div className="min-h-screen bg-[#06152F] text-white flex flex-col justify-between relative overflow-x-hidden">
      {/* Stadium Glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-32 left-1/4 w-[600px] h-[500px] bg-[#1677FF]/15 rounded-full blur-[140px]" />
        <div className="absolute -top-40 right-1/4 w-[500px] h-[500px] bg-[#F5C65A]/10 rounded-full blur-[150px]" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#06152F]/70 to-[#030B18]" />
      </div>

      {/* Top Header */}
      <header className="relative z-10 border-b border-blue-500/20 bg-[#06152F]/90 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#1677FF] to-blue-400 flex items-center justify-center shadow-md shadow-[#1677FF]/30">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-black text-base tracking-tight text-white block leading-none">
                AUCTION<span className="text-[#1677FF]">OS</span> • OWNER PORTAL
              </span>
              <span className="text-[10px] font-bold text-[#AFC4E4] uppercase tracking-wider">
                {statusData?.user?.fullName || user?.fullName} ({statusData?.user?.email || user?.email})
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link href="/" className="text-xs font-bold text-[#AFC4E4] hover:text-white px-3 py-1.5">
              Public Hub
            </Link>
            <button
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-[#0B2144] hover:bg-red-600/20 border border-blue-500/25 hover:border-red-500/40 text-xs font-bold text-[#AFC4E4] hover:text-red-200 flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Progress Stepper */}
        <div className="grid grid-cols-3 gap-3 bg-[#0B2144]/80 p-3.5 rounded-2xl border border-blue-500/20 text-xs">
          <div
            className={`p-3 rounded-xl flex items-center gap-2.5 border ${
              mustChangePassword
                ? 'bg-[#1677FF]/20 border-[#1677FF] text-white'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            }`}
          >
            {mustChangePassword ? (
              <KeyRound className="w-4 h-4 text-[#1677FF] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <div>
              <span className="text-[10px] font-black uppercase block opacity-75">Step 1</span>
              <span className="font-bold">Personal Password</span>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl flex items-center gap-2.5 border ${
              !mustChangePassword && !pendingMembership && approvedTeams.length === 0
                ? 'bg-[#1677FF]/20 border-[#1677FF] text-white'
                : pendingMembership || approvedTeams.length > 0
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-[#06152F]/70 border-blue-500/15 text-[#AFC4E4]'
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
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                : pendingMembership
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-[#06152F]/70 border-blue-500/15 text-[#AFC4E4]'
            }`}
          >
            {approvedTeams.length > 0 ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-[#F5C65A] shrink-0" />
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
          <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-bold flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 1: MANDATORY TEMPORARY PASSWORD CHANGE                  */}
        {/* ============================================================ */}
        {mustChangePassword && (
          <div className="max-w-lg mx-auto bg-[#0B2144]/95 border border-blue-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-black uppercase tracking-wider text-[#F5C65A]">
                <Lock className="w-3 h-3" />
                <span>First Login Security Step</span>
              </div>
              <h1 className="text-2xl font-black text-white">Change Temporary Password</h1>
              <p className="text-xs text-[#AFC4E4]">
                For security, replace the temporary password provided by your tournament host with a private personal password (minimum 8 characters).
              </p>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-[#AFC4E4] block mb-1.5">
                  Temporary Password (From Host)
                </label>
                <div className="relative">
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter temporary password"
                    className="w-full px-4 py-3 bg-[#06152F] border border-blue-500/25 rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-[#AFC4E4] block mb-1.5">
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
                    className="w-full px-4 py-3 bg-[#06152F] border border-blue-500/25 rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#1677FF] pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords(!showPasswords)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-[#AFC4E4] block mb-1.5">
                  Confirm Personal Password
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new personal password"
                  className="w-full px-4 py-3 bg-[#06152F] border border-blue-500/25 rounded-xl text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              <button
                type="submit"
                disabled={submittingPassword}
                className="w-full py-3.5 bg-gradient-to-r from-[#1677FF] to-blue-600 hover:from-blue-500 hover:to-blue-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-[#1677FF]/30 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {submittingPassword ? 'Updating Password...' : 'Save Personal Password & Continue'}
                </span>
              </button>
            </form>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 2A: MULTIPLE APPROVED FRANCHISES WORKSPACE SELECTOR     */}
        {/* ============================================================ */}
        {!mustChangePassword && approvedTeams.length > 1 && (
          <div className="bg-[#0B2144]/95 border border-blue-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div>
              <h2 className="text-2xl font-black text-white">Select Approved Franchise Workspace</h2>
              <p className="text-xs text-[#AFC4E4] mt-1">
                Your account is approved to manage multiple franchises. Choose a Command Center to enter.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {approvedTeams.map((team: any) => {
                const targetAuctionId =
                  team.auctionId ||
                  tournament?.auctions?.[0]?.id ||
                  '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';

                return (
                  <button
                    key={team.teamId}
                    onClick={() =>
                      router.push(`/auctions/${targetAuctionId}/owner?teamId=${team.teamId}`)
                    }
                    className="p-5 rounded-2xl bg-[#06152F] hover:bg-[#0D2852] border border-blue-500/25 hover:border-[#1677FF] flex items-center justify-between gap-4 text-left transition-all group"
                  >
                    <div className="flex items-center gap-3.5">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        color={team.color}
                        size="md"
                      />
                      <div>
                        <span className="font-black text-base text-white block">
                          {team.teamName}
                        </span>
                        <span className="text-[11px] text-[#AFC4E4]">
                          {team.tournamentName || tournament?.name} • {team.role}
                        </span>
                      </div>
                    </div>
                    <ArrowRight className="w-5 h-5 text-[#1677FF] group-hover:translate-x-1 transition-transform" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 2B: PENDING HOST APPROVAL VIEW                          */}
        {/* ============================================================ */}
        {!mustChangePassword && approvedTeams.length === 0 && pendingMembership && (
          <div className="max-w-xl mx-auto bg-[#0B2144]/95 border border-amber-500/40 rounded-3xl p-7 shadow-2xl text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
              <Clock className="w-8 h-8 text-[#F5C65A] animate-pulse" />
            </div>

            <div className="space-y-2">
              <span className="px-3 py-1 rounded-full bg-amber-500/20 text-[#F5C65A] border border-amber-500/30 text-[10px] font-black uppercase tracking-widest inline-block">
                PENDING_APPROVAL
              </span>
              <h2 className="text-2xl font-black text-white">Awaiting Host Approval</h2>
              <p className="text-xs sm:text-sm text-[#AFC4E4] leading-relaxed">
                Your franchise selection request for{' '}
                <strong className="text-white">{pendingMembership.teamName}</strong> (
                {pendingMembership.abbreviation}) has been submitted. The Tournament Host will review and approve your workspace access shortly.
              </p>
            </div>

            <div className="bg-[#06152F] rounded-2xl border border-blue-500/20 p-4 flex items-center justify-center gap-3.5">
              <TeamShield
                abbreviation={pendingMembership.abbreviation}
                color={pendingMembership.color}
                size="md"
              />
              <div className="text-left">
                <span className="font-black text-white text-sm block">
                  {pendingMembership.teamName}
                </span>
                <span className="text-[11px] text-[#AFC4E4]">
                  {tournament?.name || 'Authorized Tournament'}
                </span>
              </div>
            </div>

            <button
              onClick={fetchStatus}
              className="px-6 py-3 bg-[#1677FF] hover:bg-blue-600 text-white font-black text-xs uppercase tracking-wider rounded-xl inline-flex items-center gap-2 shadow-lg transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Check Approval Status</span>
            </button>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 2C: FRANCHISE SELECTION CARDS                           */}
        {/* ============================================================ */}
        {!mustChangePassword && approvedTeams.length === 0 && !pendingMembership && (
          <div className="space-y-5">
            {rejectedOrRevoked && (
              <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-3">
                <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                <div>
                  <span className="font-black uppercase block">
                    Previous Assignment {rejectedOrRevoked.status}: {rejectedOrRevoked.teamName}
                  </span>
                  <span className="text-rose-200/80">
                    Your previous franchise claim was {rejectedOrRevoked.status.toLowerCase()} by the host. Please select an available franchise below or contact the host.
                  </span>
                </div>
              </div>
            )}

            <div className="bg-[#0B2144]/85 border border-blue-500/25 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-blue-500/20">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#F5C65A] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{tournament?.name || 'Authorized Tournament'}</span>
                  </span>
                  <h2 className="text-2xl font-black text-white mt-1">
                    Select Your Franchise
                  </h2>
                  <p className="text-xs text-[#AFC4E4] mt-0.5">
                    Choose an available franchise below. Your selection will be sent to the Tournament Host for final approval.
                  </p>
                </div>

                <button
                  onClick={fetchStatus}
                  className="px-3.5 py-2 bg-[#06152F] hover:bg-blue-900/40 border border-blue-500/25 rounded-xl text-xs font-bold text-[#AFC4E4] hover:text-white flex items-center gap-1.5 self-start sm:self-auto"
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
                            ? 'bg-[#06152F] border-blue-500/30 hover:border-[#1677FF]'
                            : 'bg-[#06152F]/50 border-gray-800 opacity-70'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <TeamShield
                              abbreviation={f.abbreviation}
                              color={f.color}
                              size="md"
                            />
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                                f.availability === 'AVAILABLE'
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : f.availability === 'MULTI_OWNER_AVAILABLE'
                                  ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                                  : 'bg-gray-700/40 text-gray-300 border-gray-600'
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
                            <h3 className="font-black text-base text-white">{f.name}</h3>
                            <span className="text-[11px] font-mono text-[#AFC4E4]">
                              Code: {f.abbreviation}
                            </span>
                          </div>

                          <div className="p-2.5 rounded-xl bg-[#0B2144]/70 border border-blue-500/15 flex items-center justify-between text-xs">
                            <span className="text-[10px] font-bold text-[#AFC4E4] uppercase flex items-center gap-1">
                              <Wallet className="w-3 h-3 text-[#F5C65A]" />
                              <span>Purse</span>
                            </span>
                            <span className="font-black text-[#F5C65A] tabular-nums">
                              ₹{Number(f.initialPurse || 50000).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <button
                          disabled={!isAvailable || submittingTeamId === f.id}
                          onClick={() => handleSelectFranchise(f.id)}
                          className={`w-full py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                            isClaimed
                              ? 'bg-gray-800 text-gray-400 cursor-not-allowed'
                              : 'bg-[#1677FF] hover:bg-blue-500 text-white shadow-md cursor-pointer disabled:opacity-50'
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
                <div className="p-8 text-center text-xs text-[#AFC4E4] bg-[#06152F] rounded-2xl border border-blue-500/15">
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
