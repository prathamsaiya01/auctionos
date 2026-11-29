'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { TeamShield } from '@/components/ui/TeamShield';
import {
  UserPlus,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Ban,
  Power,
  KeyRound,
  RefreshCw,
  Clock,
  Users,
  AlertTriangle,
  ArrowRightLeft,
  Eye,
  EyeOff
} from 'lucide-react';

interface HostOwnerOnboardingPanelProps {
  tournamentId: string;
}

export function HostOwnerOnboardingPanel({ tournamentId }: HostOwnerOnboardingPanelProps) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [showTempPassword, setShowTempPassword] = useState(false);
  const [preAssignTeamId, setPreAssignTeamId] = useState('');
  const [submittingCreate, setSubmittingCreate] = useState(false);

  const [reassignTarget, setReassignTarget] = useState<Record<string, string>>({});
  const [resetPwUserId, setResetPwUserId] = useState<string | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['host-owner-onboarding', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/owner-onboarding/host/tournament/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId,
    refetchInterval: 10000
  });

  const teams: any[] = data?.teams || [];
  const owners: any[] = data?.owners || [];
  const pendingRequests: any[] = data?.pendingRequests || [];

  const generateTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
    let out = '';
    for (let i = 0; i < 12; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setTemporaryPassword(out);
    setShowTempPassword(true);
  };

  const handleCreateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmittingCreate(true);

    try {
      const res: any = await api.post('/owner-onboarding/host/owners', {
        email: email.trim(),
        fullName: fullName.trim(),
        temporaryPassword,
        tournamentId,
        preAssignTeamId: preAssignTeamId || ''
      });
      setFeedback({
        type: 'success',
        text: `${res.message || 'Owner account created.'} (${email.trim()})`
      });
      setEmail('');
      setFullName('');
      setTemporaryPassword('');
      setPreAssignTeamId('');
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to create owner account.' });
    } finally {
      setSubmittingCreate(false);
    }
  };

  const handleToggleActive = async (owner: any) => {
    setFeedback(null);
    setActionBusy(`toggle-${owner.id}`);
    try {
      await api.patch(`/owner-onboarding/host/owners/${owner.id}`, {
        isActive: !owner.isActive
      });
      setFeedback({
        type: 'success',
        text: `${owner.fullName} account ${!owner.isActive ? 'enabled' : 'disabled'}.`
      });
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update account status.' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleResetTempPassword = async (userId: string) => {
    if (resetPwValue.length < 8) {
      setFeedback({ type: 'error', text: 'Temporary password must be at least 8 characters.' });
      return;
    }
    setFeedback(null);
    setActionBusy(`reset-${userId}`);
    try {
      await api.patch(`/owner-onboarding/host/owners/${userId}`, {
        resetTemporaryPassword: resetPwValue
      });
      setFeedback({
        type: 'success',
        text: 'Temporary password reset. Owner must change it on next login.'
      });
      setResetPwUserId(null);
      setResetPwValue('');
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to reset password.' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleReviewMembership = async (
    membershipId: string,
    action: 'APPROVE' | 'REJECT' | 'REVOKE'
  ) => {
    setFeedback(null);
    setActionBusy(`review-${membershipId}`);
    try {
      const res: any = await api.post(`/owner-onboarding/host/memberships/${membershipId}/review`, {
        action
      });
      setFeedback({ type: 'success', text: res.message || `Request ${action.toLowerCase()}d.` });
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Action failed.' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleReassign = async (userId: string) => {
    const teamId = reassignTarget[userId];
    if (!teamId) return;
    setFeedback(null);
    setActionBusy(`reassign-${userId}`);
    try {
      const res: any = await api.post('/owner-onboarding/host/memberships/reassign', {
        userId,
        teamId,
        revokeExistingForUser: true,
        replaceExistingTeamOwner: false
      });
      setFeedback({ type: 'success', text: res.message || 'Franchise reassigned.' });
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Reassignment failed.' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleMultiOwner = async (team: any) => {
    setFeedback(null);
    setActionBusy(`multi-${team.id}`);
    try {
      const res: any = await api.patch(`/owner-onboarding/host/teams/${team.id}/multi-owner`, {
        allowMultipleOwners: !team.allowMultipleOwners
      });
      setFeedback({ type: 'success', text: res.message });
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update setting.' });
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div className="space-y-5 text-white">
      {/* Feedback Alert */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Top Grid: Create Owner Account + Pending Franchise Approvals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 1. Host Provisions New Owner Account (5 cols) */}
        <div className="lg:col-span-5 bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-sky-400" />
              <h3 className="font-black text-sm uppercase tracking-wider text-white">
                Provision Owner Account
              </h3>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-sky-300">
              No OTP / Direct Setup
            </span>
          </div>

          <form onSubmit={handleCreateOwner} className="space-y-3">
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-300 block mb-1">
                Franchise Owner Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Rohan Sharma"
                className="w-full px-3.5 py-2.5 bg-[#030d22] border border-blue-500/30 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-300 block mb-1">
                Dedicated Franchise Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner.franchise@gokulcup.com"
                className="w-full px-3.5 py-2.5 bg-[#030d22] border border-blue-500/30 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                  Temporary Password (Min 8 chars)
                </label>
                <button
                  type="button"
                  onClick={generateTempPassword}
                  className="text-[10px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                >
                  Generate Strong Temp Password
                </button>
              </div>
              <div className="relative">
                <input
                  type={showTempPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={temporaryPassword}
                  onChange={(e) => setTemporaryPassword(e.target.value)}
                  placeholder="Set one-time temporary password"
                  className="w-full px-3.5 py-2.5 bg-[#030d22] border border-blue-500/30 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowTempPassword(!showTempPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showTempPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-300 block mb-1">
                Direct Franchise Assignment (Optional)
              </label>
              <select
                value={preAssignTeamId}
                onChange={(e) => setPreAssignTeamId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#030d22] border border-blue-500/30 rounded-xl text-xs text-white focus:outline-none focus:border-sky-400"
              >
                <option value="">Owner selects franchise after first login (Host Approval)</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.abbreviation})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submittingCreate}
              className="w-full py-3 bg-[#126BFF] hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {submittingCreate ? 'Creating Account...' : 'Create Owner Account'}
            </button>
          </form>
        </div>

        {/* 2. Pending Franchise Selections Queue + Multi-Owner Settings (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Pending Approvals */}
          <div className="bg-[#061638]/95 border border-amber-500/40 rounded-3xl p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-blue-500/20">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <h3 className="font-black text-sm uppercase tracking-wider text-white">
                  Pending Franchise Approvals ({pendingRequests.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                className="text-xs font-bold text-sky-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {pendingRequests.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 bg-[#030d22] rounded-2xl border border-blue-500/15">
                No pending franchise selection requests right now.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingRequests.map((reqItem) => (
                  <div
                    key={reqItem.membershipId}
                    className="p-3.5 bg-[#030d22] rounded-2xl border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <TeamShield
                        abbreviation={reqItem.team.abbreviation}
                        color={reqItem.team.color}
                        size="sm"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-xs text-white">
                            {reqItem.user.fullName}
                          </span>
                          <span className="text-[10px] font-bold text-amber-300">
                            → {reqItem.team.name} ({reqItem.team.abbreviation})
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 block">
                          {reqItem.user.email}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionBusy === `review-${reqItem.membershipId}`}
                        onClick={() => handleReviewMembership(reqItem.membershipId, 'APPROVE')}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-black uppercase flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy === `review-${reqItem.membershipId}`}
                        onClick={() => handleReviewMembership(reqItem.membershipId, 'REJECT')}
                        className="px-3.5 py-1.5 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 rounded-xl text-[11px] font-black uppercase flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Multi-Owner Policy Per Franchise */}
          <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-blue-500/20">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                <h3 className="font-black text-sm uppercase tracking-wider text-white">
                  Franchise Ownership Policy
                </h3>
              </div>
              <span className="text-[10px] text-slate-400">
                Single owner by default unless explicitly permitted
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {teams.map((team) => {
                const approvedCount = (team.memberships || []).filter(
                  (m: any) => m.status === 'APPROVED'
                ).length;

                return (
                  <div
                    key={team.id}
                    className="p-3 bg-[#030d22] rounded-2xl border border-blue-500/20 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        color={team.color}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <span className="font-black text-xs text-white block truncate">
                          {team.name}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {approvedCount} Approved Owner{approvedCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={actionBusy === `multi-${team.id}`}
                      onClick={() => handleToggleMultiOwner(team)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border transition-colors cursor-pointer shrink-0 ${
                        team.allowMultipleOwners
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-blue-400'
                      }`}
                    >
                      {team.allowMultipleOwners ? 'Multi-Owner ON' : 'Single Owner'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Full Franchise Owner Accounts & Assignments Table */}
      <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <h3 className="font-black text-sm uppercase tracking-wider text-white">
              Franchise Owner Accounts ({owners.length})
            </h3>
          </div>
          {isLoading && <span className="text-xs text-slate-400">Loading...</span>}
        </div>

        {owners.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-[#030d22] rounded-2xl">
            No franchise owner accounts provisioned for this tournament yet.
          </div>
        ) : (
          <div className="space-y-3">
            {owners.map((owner) => {
              const primaryMembership = owner.teamMemberships?.[0] || null;

              return (
                <div
                  key={owner.id}
                  className="p-4 bg-[#030d22] rounded-2xl border border-blue-500/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Owner Identity & Account Flags */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-sm text-white">{owner.fullName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                          owner.isActive
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        {owner.isActive ? 'ACTIVE' : 'DISABLED'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase border ${
                          owner.mustChangePassword
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : 'bg-blue-500/20 text-sky-300 border-blue-500/40'
                        }`}
                      >
                        {owner.mustChangePassword ? 'Temp Password Pending' : 'Personal Password Set'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400">{owner.email}</p>

                    {/* Current Franchise Membership Pill */}
                    {primaryMembership ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: primaryMembership.team?.color || '#1677FF' }}
                          />
                          <span>
                            {primaryMembership.team?.name} ({primaryMembership.team?.abbreviation})
                          </span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase ${
                            primaryMembership.status === 'APPROVED'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : primaryMembership.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {primaryMembership.status}
                        </span>
                        {primaryMembership.status === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => handleReviewMembership(primaryMembership.id, 'REVOKE')}
                            className="text-[10px] font-bold text-rose-300 hover:text-rose-200 underline cursor-pointer"
                          >
                            Revoke Franchise
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-amber-300/80 block">
                        No franchise selected or assigned yet
                      </span>
                    )}
                  </div>

                  {/* Host Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Reassign Dropdown + Button */}
                    <div className="flex items-center gap-1.5">
                      <select
                        value={reassignTarget[owner.id] || ''}
                        onChange={(e) =>
                          setReassignTarget((prev) => ({ ...prev, [owner.id]: e.target.value }))
                        }
                        className="px-2.5 py-1.5 bg-[#061638] border border-blue-500/30 rounded-xl text-[11px] text-white focus:outline-none"
                      >
                        <option value="">Assign / Reassign...</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.abbreviation})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!reassignTarget[owner.id] || actionBusy === `reassign-${owner.id}`}
                        onClick={() => handleReassign(owner.id)}
                        className="px-3 py-1.5 bg-[#126BFF] hover:bg-blue-500 text-white rounded-xl text-[11px] font-black uppercase flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>Assign</span>
                      </button>
                    </div>

                    {/* Reset Temp Password Toggle */}
                    <button
                      type="button"
                      onClick={() => {
                        setResetPwUserId(resetPwUserId === owner.id ? null : owner.id);
                        setResetPwValue('');
                      }}
                      className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Reset PW</span>
                    </button>

                    {/* Enable / Disable Account */}
                    <button
                      type="button"
                      disabled={actionBusy === `toggle-${owner.id}`}
                      onClick={() => handleToggleActive(owner)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase flex items-center gap-1 border cursor-pointer disabled:opacity-50 ${
                        owner.isActive
                          ? 'bg-rose-500/15 hover:bg-rose-600/30 text-rose-300 border-rose-500/30'
                          : 'bg-emerald-500/15 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {owner.isActive ? <Ban className="w-3 h-3" /> : <Power className="w-3 h-3" />}
                      <span>{owner.isActive ? 'Disable' : 'Enable'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Inline Reset Password Bar when triggered */}
            {resetPwUserId && (
              <div className="p-4 bg-[#07193b] rounded-2xl border border-amber-500/40 flex flex-col sm:flex-row sm:items-center gap-3">
                <span className="text-xs font-bold text-amber-200">
                  Set New Temporary Password for{' '}
                  {owners.find((o) => o.id === resetPwUserId)?.fullName}:
                </span>
                <input
                  type="text"
                  value={resetPwValue}
                  onChange={(e) => setResetPwValue(e.target.value)}
                  placeholder="Min 8 chars temporary password"
                  className="flex-1 px-3 py-2 bg-[#030d22] border border-amber-500/30 rounded-xl text-xs text-white"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleResetTempPassword(resetPwUserId)}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#06152F] font-black text-xs uppercase rounded-xl cursor-pointer"
                  >
                    Save Temp Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetPwUserId(null)}
                    className="px-3 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
