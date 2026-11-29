'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore, User } from '@/stores/authStore';
import {
  Shield,
  ShieldCheck,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  HelpCircle,
  X,
  AlertTriangle,
  WifiOff,
  Trophy,
  Zap,
  BarChart3,
  CheckCircle2,
  Gavel,
  ArrowLeft
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const pathname = usePathname();
  const isHostLogin = pathname?.includes('/host');
  const setAuth = useAuthStore((s) => s.setAuth);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Validation & Error States
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [authError, setAuthError] = useState<{ type: 'invalid' | 'disabled' | 'network' | 'general'; message: string } | null>(null);

  // Host Assistance Modal State
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Multi-Tournament Selection State (if user has access to multiple franchises)
  const [multiTournamentUser, setMultiTournamentUser] = useState<{ user: User; token: string } | null>(null);

  const validateForm = () => {
    const errors: { identifier?: string; password?: string } = {};
    if (!identifier.trim()) {
      errors.identifier = 'Username or email is required.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!validateForm()) return;

    setLoading(true);

    try {
      const res: any = await api.post('/auth/login', {
        email: identifier.trim(),
        password
      });

      if (res.success && res.data) {
        const { user, token } = res.data;
        setAuth(user, token);

        // Role-Based Smart Navigation
        if (user.role === 'TEAM_OWNER') {
          if (user.mustChangePassword) {
            router.push('/owner/onboarding');
            return;
          }

          const authorizedTeams = user.teams || [];

          if (authorizedTeams.length === 0) {
            // Owner needs to select a franchise or await host approval
            router.push('/owner/onboarding');
          } else if (authorizedTeams.length === 1) {
            // Exactly 1 approved franchise: redirect directly to their live workspace
            const primaryTeam = authorizedTeams[0];
            const targetAuctionId = primaryTeam.auctionId || '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';
            router.push(`/auctions/${targetAuctionId}/owner`);
          } else {
            // Multiple approved franchises: show selector
            setMultiTournamentUser({ user, token });
          }
        } else if (user.role === 'AUCTIONEER') {
          router.push('/auctions/91cb7a6d-7f5f-43b5-827e-7862ccb5735e/auctioneer');
        } else {
          // Admin / Organizer
          router.push('/dashboard');
        }
      }
    } catch (err: any) {
      const errMsg = err.message || '';
      if (errMsg.toLowerCase().includes('deactivated') || errMsg.toLowerCase().includes('disabled') || errMsg.toLowerCase().includes('inactive')) {
        setAuthError({
          type: 'disabled',
          message: 'Your franchise account is inactive. Please contact the tournament host.'
        });
      } else if (errMsg.toLowerCase().includes('network') || errMsg.toLowerCase().includes('econnrefused') || errMsg.toLowerCase().includes('failed to fetch')) {
        setAuthError({
          type: 'network',
          message: 'Unable to connect to auction server. Please verify your internet connection and retry.'
        });
      } else if (errMsg.toLowerCase().includes('invalid') || errMsg.toLowerCase().includes('password') || errMsg.toLowerCase().includes('credentials')) {
        setAuthError({
          type: 'invalid',
          message: 'Invalid username/email or password. Please verify your credentials.'
        });
      } else {
        setAuthError({
          type: 'general',
          message: errMsg || 'An error occurred during authentication. Please try again.'
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const selectFranchiseWorkspace = (auctionId: string | null | undefined) => {
    const target = auctionId || '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';
    router.push(`/auctions/${target}/owner`);
  };

  return (
    <div className="min-h-screen bg-[#06152F] text-white flex flex-col justify-between relative overflow-x-hidden selection:bg-[#1677FF] selection:text-white">
      {/* Stadium Floodlight Visual Atmosphere */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        {/* Overhead Floodlights */}
        <div className="absolute -top-32 left-1/4 w-[600px] h-[500px] bg-[#1677FF]/15 rounded-full blur-[140px]" />
        <div className="absolute -top-40 right-1/4 w-[500px] h-[500px] bg-[#F5C65A]/10 rounded-full blur-[150px]" />
        {/* Stadium Navy Depth Gradients */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#06152F]/70 to-[#030B18]" />
        {/* Subtle Pitch Lines Grid */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 50%, #1677FF 1px, transparent 1px), linear-gradient(to right, #FFFFFF 1px, transparent 1px)',
            backgroundSize: '48px 48px, 96px 96px'
          }}
        />
      </div>

      {/* Main Container */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-12">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          
          {/* ======================================================== */}
          {/* LEFT COLUMN: BRANDING & TOURNAMENT IDENTITY (DESKTOP)   */}
          {/* ======================================================== */}
          <div className="lg:col-span-7 space-y-6 lg:space-y-8 text-left">
            {/* Header Identity Row */}
            <div className="flex flex-wrap items-center gap-4">
              {/* AuctionOS Wordmark Crest */}
              <div className="flex items-center gap-3 bg-[#0B2144]/80 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-blue-500/20 shadow-lg">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#1677FF] to-blue-400 flex items-center justify-center text-white font-black text-lg shadow-md shadow-[#1677FF]/30">
                  <Shield className="w-5 h-5 text-white fill-white/20" />
                </div>
                <div>
                  <div className="flex items-center gap-1 leading-none">
                    <span className="font-black text-lg tracking-tight text-white">AUCTION</span>
                    <span className="font-black text-lg tracking-tight text-[#1677FF]">OS</span>
                  </div>
                  <span className="text-[10px] font-bold text-[#AFC4E4] uppercase tracking-wider block mt-0.5">
                    Cricket Franchise Platform
                  </span>
                </div>
              </div>

              {/* Tournament Badge */}
              <div className="inline-flex items-center gap-2 bg-[#0B2144]/60 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-[#F5C65A]/30 text-xs font-bold text-[#F5C65A]">
                <Sparkles className="w-3.5 h-3.5 text-[#F5C65A]" />
                <span className="tracking-wide uppercase text-[11px]">Gokul Cup 2027 • Season 2</span>
              </div>
            </div>

            {/* Main Headline & Supporting Copy */}
            <div className="space-y-2 sm:space-y-3">
              <h1 className="text-xl sm:text-3xl lg:text-5xl font-black tracking-tight text-white leading-tight">
                <span className="block sm:inline">{isHostLogin ? 'LEAD AUCTIONEER. ' : 'YOUR FRANCHISE. '}</span>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#1677FF] via-blue-400 to-[#F5C65A]">
                  {isHostLogin ? 'HOST CONTROL DESK.' : 'YOUR STRATEGY.'}
                </span>
              </h1>
              <p className="hidden sm:block text-sm sm:text-base text-[#AFC4E4] max-w-xl leading-relaxed font-medium">
                {isHostLogin
                  ? 'Authoritative lot advancement, countdown timer synchronization, hammer confirmations, and tournament operations.'
                  : 'Manage your squad, track the auction and make smarter bidding decisions. Enter your private workspace to compete live in the Gokul Cup 2027 player auction.'}
              </p>
            </div>

            {/* Strategic Value Props / Feature Pillars (Desktop only) */}
            <div className="hidden lg:grid grid-cols-3 gap-3 pt-2">
              <div className="bg-[#0B2144]/50 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 flex flex-col justify-between">
                <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-[#1677FF] flex items-center justify-center mb-2">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white tracking-wide uppercase">Tactile Bidding</h4>
                  <p className="text-[11px] text-[#AFC4E4] mt-1 leading-normal">
                    Real-time paddle synchronization with haptic feedback.
                  </p>
                </div>
              </div>

              <div className="bg-[#0B2144]/50 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 flex flex-col justify-between">
                <div className="w-8 h-8 rounded-xl bg-[#F5C65A]/15 text-[#F5C65A] flex items-center justify-center mb-2">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white tracking-wide uppercase">Private Vault</h4>
                  <p className="text-[11px] text-[#AFC4E4] mt-1 leading-normal">
                    Strictly isolated purse limits and confidential strategies.
                  </p>
                </div>
              </div>

              <div className="bg-[#0B2144]/50 backdrop-blur-md p-4 rounded-2xl border border-blue-500/15 flex flex-col justify-between">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mb-2">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-white tracking-wide uppercase">AI Advisor</h4>
                  <p className="text-[11px] text-[#AFC4E4] mt-1 leading-normal">
                    Dynamic maximum safe bid calculation for every lot.
                  </p>
                </div>
              </div>
            </div>

            {/* Official Tournament Organizer Footnote (Desktop only) */}
            <div className="hidden lg:flex items-center gap-4 text-xs text-[#AFC4E4]/80 pt-2">
              <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 p-1 flex items-center justify-center shrink-0">
                <img
                  src="/images/gokul/kvo_mandal_logo.png"
                  alt="KVO Mandal"
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <div className="text-[11px] leading-tight">
                <span className="font-bold text-white block">Shree Goregaon KVO Jain Pragati Mandal</span>
                <span className="text-[#AFC4E4]">GKUG — Goregaon Kutchi United Group</span>
              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN: PREMIUM FRANCHISE LOGIN CARD              */}
          {/* ======================================================== */}
          <div className="lg:col-span-5 w-full max-w-md mx-auto">
            <div className="relative rounded-3xl bg-[#0B2144]/90 backdrop-blur-xl border border-blue-500/25 p-7 sm:p-9 shadow-2xl shadow-black/60 overflow-hidden">
              {/* Subtle card top glow */}
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#1677FF] to-[#F5C65A]" />
              <div className="absolute -right-12 -top-12 w-40 h-40 bg-[#1677FF]/10 rounded-full blur-2xl pointer-events-none" />

              {/* Multi-Tournament Selection View */}
              {multiTournamentUser ? (
                <div className="space-y-6">
                  <div className="text-center space-y-1.5">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-[#1677FF]/20 border border-[#1677FF]/40 flex items-center justify-center text-[#1677FF] mb-3">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl font-black text-white tracking-tight uppercase">
                      Select Franchise Workspace
                    </h2>
                    <p className="text-xs text-[#AFC4E4]">
                      Your account is authorized for multiple tournament teams. Choose a franchise to enter:
                    </p>
                  </div>

                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                    {multiTournamentUser.user.teams?.map((team) => (
                      <button
                        key={team.teamId}
                        onClick={() => selectFranchiseWorkspace(team.auctionId)}
                        className="w-full p-4 rounded-2xl bg-[#06152F] hover:bg-[#06152F]/80 border border-blue-500/20 hover:border-[#1677FF] text-left transition-all flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-sm shadow-md"
                            style={{ backgroundColor: team.color || '#1677FF' }}
                          >
                            {team.abbreviation}
                          </div>
                          <div>
                            <h4 className="text-sm font-black text-white group-hover:text-[#1677FF] transition-colors">
                              {team.teamName}
                            </h4>
                            <p className="text-[11px] text-[#AFC4E4]">
                              {team.tournamentName || 'Gokul Cup 2027'} • {team.role.replace(/_/g, ' ')}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#AFC4E4] group-hover:text-white group-hover:translate-x-1 transition-all" />
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => setMultiTournamentUser(null)}
                    className="w-full py-2 text-xs font-bold text-[#AFC4E4] hover:text-white transition-colors text-center"
                  >
                    ← Sign In with Different Account
                  </button>
                </div>
              ) : (
                /* Primary Login Form View */
                <div className="space-y-6">
                  {/* Card Header */}
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-[10px] font-black uppercase tracking-wider text-blue-300 mb-1">
                      {isHostLogin ? (
                        <>
                          <Gavel className="w-3 h-3 text-red-400" />
                          <span className="text-red-300">Host & Official Access</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3 text-[#1677FF]" />
                          <span>Authorized Access Only</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-2xl font-black text-white tracking-tight uppercase">
                      {isHostLogin ? 'HOST CONTROL SIGN IN' : 'WELCOME BACK'}
                    </h2>
                    <p className="text-xs text-[#AFC4E4] font-medium leading-relaxed">
                      {isHostLogin
                        ? 'Sign in to access the auctioneer console, lot controls and tournament operations.'
                        : 'Sign in to access your private franchise workspace.'}
                    </p>
                  </div>

                  {/* Authentication Alerts / Banners */}
                  {authError && (
                    <div
                      className={`p-3.5 rounded-2xl text-xs flex items-start gap-3 border transition-all ${
                        authError.type === 'network'
                          ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
                          : authError.type === 'disabled'
                          ? 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                          : 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                      }`}
                    >
                      {authError.type === 'network' ? (
                        <WifiOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 text-[11px] leading-relaxed font-semibold">
                        {authError.message}
                      </div>
                    </div>
                  )}

                  {/* Form */}
                  <form onSubmit={handleLogin} className="space-y-4">
                    {/* Field 1: Username or Email */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-black uppercase tracking-wider text-[#AFC4E4]">
                        USERNAME OR EMAIL
                      </label>
                      <div className="relative">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#AFC4E4] pointer-events-none">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          value={identifier}
                          onChange={(e) => {
                            setIdentifier(e.target.value);
                            if (fieldErrors.identifier) {
                              setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
                            }
                          }}
                          placeholder="Enter your username or email"
                          autoComplete="username"
                          className={`w-full pl-10 pr-4 py-3 bg-[#06152F] border rounded-xl text-sm font-medium text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#1677FF]/50 transition-all ${
                            fieldErrors.identifier
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-blue-500/20 focus:border-[#1677FF]'
                          }`}
                        />
                      </div>
                      {fieldErrors.identifier && (
                        <p className="text-[11px] font-semibold text-rose-400 pl-1">
                          {fieldErrors.identifier}
                        </p>
                      )}
                    </div>

                    {/* Field 2: Password */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-[11px] font-black uppercase tracking-wider text-[#AFC4E4]">
                          PASSWORD
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowHelpModal(true)}
                          className="text-[11px] font-bold text-[#F5C65A] hover:text-yellow-300 transition-colors"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#AFC4E4] pointer-events-none">
                          <Lock className="w-4 h-4" />
                        </div>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (fieldErrors.password) {
                              setFieldErrors((prev) => ({ ...prev, password: undefined }));
                            }
                          }}
                          placeholder="Enter your password"
                          autoComplete="current-password"
                          className={`w-full pl-10 pr-11 py-3 bg-[#06152F] border rounded-xl text-sm font-medium text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[#1677FF]/50 transition-all ${
                            fieldErrors.password
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-blue-500/20 focus:border-[#1677FF]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#AFC4E4] hover:text-white transition-colors p-1"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p className="text-[11px] font-semibold text-rose-400 pl-1">
                          {fieldErrors.password}
                        </p>
                      )}
                    </div>

                    {/* Primary Sign-In Button */}
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full mt-2 py-3.5 px-5 bg-gradient-to-r from-[#1677FF] to-blue-600 hover:from-blue-600 hover:to-blue-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-[#1677FF]/30 hover:shadow-[#1677FF]/50 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none"
                    >
                      {loading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>AUTHENTICATING...</span>
                        </>
                      ) : (
                        <>
                          <span>{isHostLogin ? 'SIGN IN TO HOST CONSOLE' : 'SIGN IN TO YOUR FRANCHISE'}</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Assistance & Access Switcher Footnotes */}
                  <div className="pt-3 border-t border-blue-500/10 space-y-2 text-center">
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowHelpModal(true)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#AFC4E4] hover:text-white transition-colors"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-[#F5C65A]" />
                        <span>
                          {isHostLogin
                            ? 'Need credentials or admin authorization? Contact System Host'
                            : 'Need help accessing your franchise? Contact Host Assistance'}
                        </span>
                      </button>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1 text-[11px]">
                      {isHostLogin ? (
                        <Link
                          href="/owner/login"
                          className="font-bold text-[#AFC4E4] hover:text-[#1677FF] transition-colors flex items-center gap-1"
                        >
                          <Shield className="w-3 h-3 text-[#1677FF]" />
                          <span>Franchise Owner? Sign in here →</span>
                        </Link>
                      ) : (
                        <Link
                          href="/host/login"
                          className="font-bold text-[#AFC4E4] hover:text-red-400 transition-colors flex items-center gap-1"
                        >
                          <Gavel className="w-3 h-3 text-red-400" />
                          <span>Host or Lead Auctioneer? Sign in here →</span>
                        </Link>
                      )}
                      <span className="text-gray-600 hidden sm:inline">•</span>
                      <Link
                        href="/"
                        className="font-semibold text-gray-400 hover:text-white transition-colors flex items-center gap-1"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Back to Guest Experience</span>
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {/* Card Footer */}
              <div className="mt-6 pt-4 border-t border-blue-500/15 text-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#AFC4E4]/60">
                  SECURE ACCESS • POWERED BY AUCTIONOS
                </span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Global Bottom Bar / Status Footer */}
      <footer className="relative z-10 py-4 px-6 border-t border-blue-500/10 bg-[#030B18]/70 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between text-[11px] text-[#AFC4E4]/70 gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>Gokul Cup 2027 Auction Engine Active • Multiplayer Sync Ready</span>
        </div>
        <div>
          <span>Official Host Portal • GKUG Goregaon Kutchi United Group</span>
        </div>
      </footer>

      {/* ======================================================== */}
      {/* HOST ASSISTANCE MODAL (FORGOT PASSWORD / CREDENTIALS)    */}
      {/* ======================================================== */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#0B2144] border border-blue-500/30 rounded-3xl max-w-md w-full p-6 shadow-2xl text-left space-y-4 relative">
            <button
              onClick={() => setShowHelpModal(false)}
              className="absolute right-5 top-5 text-[#AFC4E4] hover:text-white transition-colors p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-[#F5C65A]/15 text-[#F5C65A] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-white uppercase tracking-tight">
                Franchise Host Assistance
              </h3>
              <p className="text-xs text-[#AFC4E4] leading-relaxed">
                For tournament integrity and confidential bidding security, franchise owner accounts are created and managed directly by the tournament host.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#06152F] border border-blue-500/20 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-white font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Credential Reset Procedure</span>
              </div>
              <p className="text-[11px] text-[#AFC4E4] leading-relaxed">
                If you have forgotten your password or have not received your official franchise access credentials, please contact:
              </p>
              <div className="pt-1 text-[11px] font-mono text-[#F5C65A] space-y-1">
                <div>• Tournament Desk: <strong>Gokul Cup Control Room</strong></div>
                <div>• Organizer: <strong>Shree Goregaon KVO Jain Pragati Mandal</strong></div>
                <div>• Support Email: <strong>support@auctionos.com</strong></div>
              </div>
            </div>

            <button
              onClick={() => setShowHelpModal(false)}
              className="w-full py-2.5 bg-[#1677FF] hover:bg-blue-600 text-white font-bold text-xs uppercase rounded-xl transition-colors"
            >
              Understood
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
