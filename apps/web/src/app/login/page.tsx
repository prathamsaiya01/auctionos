'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuthStore, User } from '@/stores/authStore';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { RoyalStageBackdrop } from '@/components/ui/RoyalPrimitives';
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

        const rawRedirect =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('redirect')
            : null;
        const safeRedirect =
          rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
            ? rawRedirect
            : null;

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
          } else if (safeRedirect && safeRedirect.includes('/owner')) {
            router.push(safeRedirect);
          } else if (authorizedTeams.length === 1) {
            // Exactly 1 approved franchise: redirect directly to their live workspace
            const primaryTeam = authorizedTeams[0];
            if (primaryTeam.auctionId) {
              router.push(`/auctions/${primaryTeam.auctionId}/owner?teamId=${primaryTeam.teamId}`);
            } else {
              router.push('/owner/onboarding');
            }
          } else {
            // Multiple approved franchises: show selector
            setMultiTournamentUser({ user, token });
          }
        } else if (user.role === 'AUCTIONEER' || user.role === 'ASSISTANT_AUCTIONEER') {
          router.push(safeRedirect || '/auctioneer');
        } else {
          // Host / Multi-tournament Organizer
          router.push(safeRedirect || '/dashboard');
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

  const selectFranchiseWorkspace = (auctionId: string | null | undefined, teamId?: string) => {
    if (!auctionId) {
      router.push('/owner/onboarding');
      return;
    }
    router.push(teamId ? `/auctions/${auctionId}/owner?teamId=${teamId}` : `/auctions/${auctionId}/owner`);
  };

  return (
    <div className="min-h-screen royal-stage-bg text-royal-softCream flex flex-col justify-between relative overflow-x-hidden">
      <RoyalStageBackdrop />

      {/* Main Container */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-12">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          
          {/* ======================================================== */}
          {/* LEFT COLUMN: BRANDING & TOURNAMENT IDENTITY (DESKTOP)   */}
          {/* ======================================================== */}
          <div className="lg:col-span-7 space-y-6 lg:space-y-8 text-left">
            {/* Header Identity Row */}
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/" className="inline-flex items-center hover:opacity-95 transition-opacity">
                <AuctionOSLogo variant="color" size="lg" />
              </Link>

              <div className="inline-flex items-center gap-2 bg-royal-burgundy/85 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-royal-gold/60 text-xs font-bold text-royal-antique shadow-md">
                <Sparkles className="w-3.5 h-3.5 text-royal-antique" />
                <span className="tracking-wide uppercase text-[11px]">Gokul Cup 2027 • Season 2</span>
              </div>
            </div>

            {/* Main Headline & Supporting Copy */}
            <div className="space-y-2 sm:space-y-3">
              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-display font-bold uppercase tracking-tight text-royal-softCream leading-tight">
                <span className="block sm:inline">{isHostLogin ? 'LEAD AUCTIONEER. ' : 'YOUR FRANCHISE. '}</span>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-royal-antique via-royal-cream to-royal-gold">
                  {isHostLogin ? 'HOST CONTROL DESK.' : 'YOUR STRATEGY.'}
                </span>
              </h1>
              <p className="hidden sm:block text-sm sm:text-base text-royal-parchment/90 max-w-xl leading-relaxed font-medium">
                {isHostLogin
                  ? 'Authoritative lot advancement, countdown timer synchronization, hammer confirmations, and tournament operations.'
                  : 'Manage your squad, track the auction and make smarter bidding decisions. Enter your private workspace to compete live in the Gokul Cup 2027 player auction.'}
              </p>
            </div>

            {/* Strategic Value Props (Parchment Feature Pillars) */}
            <div className="hidden lg:grid grid-cols-3 gap-3.5 pt-2">
              <div className="parchment-card p-4 rounded-2xl flex flex-col justify-between">
                <div className="w-8 h-8 rounded-xl bg-royal-red/15 text-royal-red border border-royal-red/30 flex items-center justify-center mb-2">
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-royal-brown tracking-wide uppercase">Live Stage Sync</h4>
                  <p className="text-[11px] text-admin-muted mt-1 leading-normal">
                    Real-time auction status &amp; lot countdown synchronization.
                  </p>
                </div>
              </div>

              <div className="parchment-card p-4 rounded-2xl flex flex-col justify-between">
                <div className="w-8 h-8 rounded-xl bg-royal-gold/20 text-royal-brown border border-royal-borderGold/60 flex items-center justify-center mb-2">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-royal-brown tracking-wide uppercase">Private Vault</h4>
                  <p className="text-[11px] text-admin-muted mt-1 leading-normal">
                    Strictly isolated purse limits and confidential strategies.
                  </p>
                </div>
              </div>

              <div className="parchment-card p-4 rounded-2xl flex flex-col justify-between">
                <div className="w-8 h-8 rounded-xl bg-royal-emerald/15 text-royal-emerald border border-royal-emerald/35 flex items-center justify-center mb-2">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-royal-brown tracking-wide uppercase">AI Advisor</h4>
                  <p className="text-[11px] text-admin-muted mt-1 leading-normal">
                    Dynamic maximum safe bid calculation for every lot.
                  </p>
                </div>
              </div>
            </div>

            {/* Official Tournament Organizer Footnote */}
            <div className="hidden lg:flex items-center gap-4 text-xs text-royal-parchment pt-2">
              <div className="w-10 h-10 rounded-xl bg-royal-softCream border border-royal-gold/70 p-1 flex items-center justify-center shrink-0 shadow-sm">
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
                <span className="font-bold text-royal-cream block">Shree Goregaon KVO Jain Pragati Mandal</span>
                <span className="text-royal-parchment/85">GKUG — Goregaon Kutchi United Group</span>
              </div>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT COLUMN: ROYAL PARCHMENT LOGIN CARD                */}
          {/* ======================================================== */}
          <div className="lg:col-span-5 w-full max-w-md mx-auto">
            <div className="relative rounded-3xl parchment-surface border-2 border-royal-gold p-7 sm:p-9 shadow-2xl overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-royal-maroon via-royal-gold to-royal-emerald" />

              {/* Multi-Tournament Selection View */}
              {multiTournamentUser ? (
                <div className="space-y-6">
                  <div className="text-center space-y-1.5">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-royal-maroon text-royal-antique border border-royal-gold flex items-center justify-center mb-3 shadow-md">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl font-black text-royal-brown tracking-tight uppercase">
                      Select Franchise Workspace
                    </h2>
                    <p className="text-xs text-admin-muted">
                      Your account is authorized for multiple tournament teams. Choose a franchise to enter:
                    </p>
                  </div>

                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                    {multiTournamentUser.user.teams?.map((team) => (
                      <button
                        key={team.teamId}
                        onClick={() => selectFranchiseWorkspace(team.auctionId, team.teamId)}
                        className="w-full p-4 rounded-2xl bg-royal-softCream hover:bg-white border border-royal-borderGold/70 hover:border-royal-red text-left transition-all flex items-center justify-between group shadow-xs"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-sm shadow-md border border-royal-gold/50"
                            style={{ backgroundColor: team.color || '#650F13' }}
                          >
                            {team.abbreviation}
                          </div>
                          <div>
                            <h4 className="text-sm font-black text-royal-brown group-hover:text-royal-red transition-colors">
                              {team.teamName}
                            </h4>
                            <p className="text-[11px] text-admin-muted">
                              {team.tournamentName || 'Tournament Workspace'}
                              {team.tournamentSeason ? ` • ${team.tournamentSeason}` : ''} • {team.role.replace(/_/g, ' ')}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-admin-muted group-hover:text-royal-red group-hover:translate-x-1 transition-all" />
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => setMultiTournamentUser(null)}
                    className="w-full py-2 text-xs font-bold text-admin-muted hover:text-royal-maroon transition-colors text-center"
                  >
                    ← Sign In with Different Account
                  </button>
                </div>
              ) : (
                /* Primary Login Form View */
                <div className="space-y-6">
                  {/* Card Header */}
                  <div className="space-y-1.5">
                    <div
                      className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider mb-1 border ${
                        isHostLogin
                          ? 'bg-royal-red/15 border-royal-red/40 text-royal-maroon'
                          : 'bg-royal-emerald/15 border-royal-emerald/35 text-royal-forest'
                      }`}
                    >
                      {isHostLogin ? (
                        <>
                          <Gavel className="w-3 h-3 text-royal-red" />
                          <span>Host &amp; Official Access</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3 h-3 text-royal-emerald" />
                          <span>Authorized Access Only</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-2xl font-black text-royal-brown tracking-tight uppercase">
                      {isHostLogin ? 'HOST CONTROL SIGN IN' : 'WELCOME BACK'}
                    </h2>
                    <p className="text-xs text-admin-muted font-medium leading-relaxed">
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
                          ? 'bg-amber-100 border-royal-warning text-royal-brown'
                          : 'bg-red-100 border-royal-red/50 text-royal-maroon'
                      }`}
                    >
                      {authError.type === 'network' ? (
                        <WifiOff className="w-4 h-4 text-royal-warning shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-royal-red shrink-0 mt-0.5" />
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
                      <label className="block text-[11px] font-black uppercase tracking-wider text-royal-brown">
                        USERNAME OR EMAIL
                      </label>
                      <div className="relative">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-admin-muted pointer-events-none">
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
                          className={`w-full pl-10 pr-4 py-3 bg-royal-softCream border rounded-xl text-sm font-medium text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:ring-2 focus:ring-royal-gold/55 focus:bg-white transition-all ${
                            fieldErrors.identifier
                              ? 'border-royal-error focus:border-royal-error'
                              : 'border-royal-borderGold/80 focus:border-royal-gold'
                          }`}
                        />
                      </div>
                      {fieldErrors.identifier && (
                        <p className="text-[11px] font-semibold text-royal-error pl-1">
                          {fieldErrors.identifier}
                        </p>
                      )}
                    </div>

                    {/* Field 2: Password */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-[11px] font-black uppercase tracking-wider text-royal-brown">
                          PASSWORD
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowHelpModal(true)}
                          className="text-[11px] font-bold text-royal-red hover:text-royal-maroon transition-colors"
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <div className="relative">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-admin-muted pointer-events-none">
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
                          className={`w-full pl-10 pr-11 py-3 bg-royal-softCream border rounded-xl text-sm font-medium text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:ring-2 focus:ring-royal-gold/55 focus:bg-white transition-all ${
                            fieldErrors.password
                              ? 'border-royal-error focus:border-royal-error'
                              : 'border-royal-borderGold/80 focus:border-royal-gold'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-admin-muted hover:text-royal-brown transition-colors p-1"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <p className="text-[11px] font-semibold text-royal-error pl-1">
                          {fieldErrors.password}
                        </p>
                      )}
                    </div>

                    {/* Primary Sign-In Button */}
                    <button
                      type="submit"
                      disabled={loading}
                      className={`w-full mt-2 py-3.5 px-5 font-black text-xs uppercase tracking-wider rounded-xl hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none ${
                        isHostLogin
                          ? 'btn-royal-crimson'
                          : 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-lg hover:brightness-110'
                      }`}
                    >
                      {loading ? (
                        <>
                          <div className="w-4 h-4 border-2 border-royal-cream border-t-transparent rounded-full animate-spin" />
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
                  <div className="pt-3 border-t border-royal-borderGold/40 space-y-2 text-center">
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowHelpModal(true)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-admin-muted hover:text-royal-brown transition-colors"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-royal-gold" />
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
                          className="font-bold text-royal-emerald hover:text-royal-forest transition-colors flex items-center gap-1"
                        >
                          <Shield className="w-3 h-3" />
                          <span>Franchise Owner? Sign in here →</span>
                        </Link>
                      ) : (
                        <Link
                          href="/host/login"
                          className="font-bold text-royal-red hover:text-royal-maroon transition-colors flex items-center gap-1"
                        >
                          <Gavel className="w-3 h-3" />
                          <span>Host or Lead Auctioneer? Sign in here →</span>
                        </Link>
                      )}
                      <span className="text-royal-borderGold hidden sm:inline">•</span>
                      <Link
                        href="/"
                        className="font-semibold text-admin-muted hover:text-royal-brown transition-colors flex items-center gap-1"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Back to Guest Experience</span>
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {/* Card Footer */}
              <div className="mt-6 pt-4 border-t border-royal-borderGold/40 text-center">
                <span className="text-[10px] font-black uppercase tracking-widest text-admin-muted/80">
                  SECURE ACCESS • POWERED BY AUCTIONOS
                </span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Global Bottom Bar / Status Footer */}
      <footer className="relative z-10 py-4 px-6 border-t border-royal-gold/35 bg-royal-burgundy/85 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between text-[11px] text-royal-parchment/90 gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>Royal Cricket Auction Engine Active • Multiplayer Sync Ready</span>
        </div>
        <div>
          <span>Official Host Portal • GKUG Goregaon Kutchi United Group</span>
        </div>
      </footer>

      {/* ======================================================== */}
      {/* HOST ASSISTANCE MODAL                                    */}
      {/* ======================================================== */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="parchment-surface border-2 border-royal-gold rounded-3xl max-w-md w-full p-6 shadow-2xl text-left space-y-4 relative">
            <button
              onClick={() => setShowHelpModal(false)}
              className="absolute right-5 top-5 text-admin-muted hover:text-royal-red transition-colors p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-royal-maroon text-royal-antique border border-royal-gold flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-royal-brown uppercase tracking-tight">
                Franchise Host Assistance
              </h3>
              <p className="text-xs text-admin-muted leading-relaxed">
                For tournament integrity and confidential bidding security, franchise owner accounts are created and managed directly by the tournament host.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-royal-softCream border border-royal-borderGold/60 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 text-royal-brown font-bold">
                <CheckCircle2 className="w-4 h-4 text-royal-emerald" />
                <span>Credential Reset Procedure</span>
              </div>
              <p className="text-[11px] text-admin-muted leading-relaxed">
                If you have forgotten your password or have not received your official franchise access credentials, please contact:
              </p>
              <div className="pt-1 text-[11px] font-mono text-royal-maroon space-y-1">
                <div>• Tournament Desk: <strong>Gokul Cup Control Room</strong></div>
                <div>• Organizer: <strong>Shree Goregaon KVO Jain Pragati Mandal</strong></div>
                <div>• Support Email: <strong>support@auctionos.com</strong></div>
              </div>
            </div>

            <button
              onClick={() => setShowHelpModal(false)}
              className="w-full py-2.5 btn-royal-crimson font-bold text-xs uppercase rounded-xl transition-colors"
            >
              Understood
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
