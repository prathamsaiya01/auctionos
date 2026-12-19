'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Search,
  ShieldCheck,
  ChevronDown,
  LogOut,
  User as UserIcon,
  HelpCircle,
  Trophy,
  ExternalLink,
  Menu,
  Smartphone
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { disconnectSocket } from '@/lib/socket';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MobileRemoteModal } from '@/components/host/MobileRemoteModal';

interface AdminNavbarProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
}

export function AdminNavbar({ title, subtitle, actions, breadcrumbs }: AdminNavbarProps) {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [showMobileRemote, setShowMobileRemote] = useState(false);

  const handleConfirmLogout = () => {
    disconnectSocket();
    logout();
    setShowProfileMenu(false);
    setShowLogoutDialog(false);
    router.replace('/login');
  };

  return (
    <>
      <header className="w-full max-w-full min-h-16 royal-burgundy-bar px-3 sm:px-6 md:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-20 overflow-x-hidden">
        {/* Left: Mobile Drawer Trigger + Title & Breadcrumbs */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[180px]">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('auctionos:open-mobile-nav'))}
            aria-label="Open navigation menu"
            className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-royal-gold/50 bg-royal-maroon/70 text-royal-cream hover:bg-royal-maroon active:scale-95 transition-all shrink-0 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex flex-col justify-center min-w-0 flex-1 overflow-hidden">
          {breadcrumbs && breadcrumbs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-royal-parchment/80 mb-0.5">
              {breadcrumbs.map((b, i) => (
                <React.Fragment key={i}>
                  {b.href ? (
                    <Link href={b.href} className="hover:text-royal-antique transition-colors">
                      {b.label}
                    </Link>
                  ) : (
                    <span className="text-royal-cream">{b.label}</span>
                  )}
                  {i < breadcrumbs.length - 1 && <span className="text-royal-gold/70">/</span>}
                </React.Fragment>
              ))}
            </div>
          )}
          <h1 className="text-base sm:text-lg md:text-xl font-black text-royal-softCream tracking-tight truncate">
            {title}
          </h1>
          {subtitle && !breadcrumbs && (
            <p className="hidden sm:block text-[11px] text-royal-parchment/85 truncate">{subtitle}</p>
          )}
          </div>
        </div>

        {/* Right: Actions & User Section */}
        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 min-w-0 max-w-full">
          {actions}

          <div className="h-5 w-px bg-royal-gold/35 hidden md:block" />

          {/* Phone Remote Control Trigger */}
          {user?.role !== 'TEAM_OWNER' && (
            <button
              type="button"
              onClick={() => setShowMobileRemote(true)}
              title="Open QR Code & Link to Control from Phone"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-royal-maroon/80 hover:bg-royal-maroon text-royal-cream border border-royal-gold/60 text-xs font-black transition-all cursor-pointer min-h-[38px]"
            >
              <Smartphone className="w-3.5 h-3.5 text-royal-antique shrink-0" />
              <span className="hidden lg:inline">Phone Remote</span>
            </button>
          )}

          {/* Database Live Sync Pill */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-royal-emerald/90 text-royal-cream rounded-full border border-royal-gold/60 text-xs font-bold shadow-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
            <span className="text-[11px]">Database Active</span>
          </div>

          {/* Profile Menu Trigger */}
          <div className="relative">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-royal-maroon/70 border border-transparent hover:border-royal-gold/40 transition-colors"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-royal-antique to-royal-gold text-royal-brown flex items-center justify-center font-black text-xs shadow-xs border border-royal-cream/60">
                {user?.fullName?.charAt(0) || 'A'}
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-royal-parchment hidden sm:block" />
            </button>

            {/* Dropdown Menu */}
            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-56 parchment-surface rounded-2xl shadow-xl p-2 z-50 animate-scale-up">
                <div className="px-3 py-2 border-b border-royal-borderGold/40">
                  <p className="text-xs font-black text-royal-brown truncate">{user?.fullName}</p>
                  <p className="text-[10px] text-admin-muted truncate">{user?.email}</p>
                  <span className="inline-block mt-1 px-2 py-0.5 bg-royal-maroon text-royal-cream border border-royal-gold/60 rounded-md text-[9px] font-black uppercase">
                    {user?.role}
                  </span>
                </div>

                <div className="py-1">
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowLogoutDialog(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-royal-red hover:bg-red-100/80 rounded-xl transition-colors text-left"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <MobileRemoteModal
        isOpen={showMobileRemote}
        onClose={() => setShowMobileRemote(false)}
      />

      {/* Logout Confirmation */}
      <ConfirmDialog
        isOpen={showLogoutDialog}
        onClose={() => setShowLogoutDialog(false)}
        onConfirm={handleConfirmLogout}
        title="Sign Out of AuctionOS"
        description="Are you sure you want to end your current session? You will be redirected to the sign-in portal."
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        variant="danger"
        iconType="logout"
      />
    </>
  );
}
