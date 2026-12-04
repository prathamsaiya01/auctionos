'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Trophy,
  Users,
  UserCheck,
  FileSpreadsheet,
  Gavel,
  Bell,
  Settings,
  Layers,
  LogOut,
  ExternalLink,
  Tv,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ShieldCheck,
  Building2,
  X
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { disconnectSocket } from '@/lib/socket';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface SidebarProps {
  tournamentId?: string;
  auctionId?: string;
}

export function AdminSidebar({ tournamentId, auctionId }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    const onOpen = () => setMobileOpen(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('auctionos:open-mobile-nav', onOpen);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('auctionos:open-mobile-nav', onOpen);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleConfirmLogout = () => {
    setIsLoggingOut(true);
    // Disconnect any active sockets
    disconnectSocket();
    // Clear user state & storage
    logout();
    setIsLoggingOut(false);
    setShowLogoutDialog(false);
    // Explicit router redirect to login
    router.replace('/login');
  };

  const navItems = [
    {
      label: 'Dashboard',
      href: '/dashboard',
      icon: LayoutDashboard,
      active: pathname === '/dashboard'
    },
    ...(user?.role !== 'TEAM_OWNER'
      ? [
          {
            label: 'Auctioneer Hub',
            href: '/auctioneer',
            icon: Gavel,
            active: pathname === '/auctioneer'
          }
        ]
      : []),
    ...(tournamentId
      ? [
          {
            label: 'Overview',
            href: `/tournaments/${tournamentId}`,
            icon: Layers,
            active: pathname === `/tournaments/${tournamentId}`
          },
          {
            label: 'Franchise Teams',
            href: `/tournaments/${tournamentId}/teams`,
            icon: Users,
            active: pathname.includes('/teams')
          },
          {
            label: 'Player Database',
            href: `/tournaments/${tournamentId}/players`,
            icon: UserCheck,
            active: pathname.includes('/players')
          },
          {
            label: 'Excel / CSV Import',
            href: `/tournaments/${tournamentId}/import`,
            icon: FileSpreadsheet,
            active: pathname.includes('/import')
          },
          {
            label: 'Notifications',
            href: `/tournaments/${tournamentId}/notifications`,
            icon: Bell,
            active: pathname.includes('/notifications')
          }
        ]
      : [])
  ];

  return (
    <>
      <aside
        className={`hidden md:flex bg-white border-r border-admin-border flex-col justify-between h-screen sticky top-0 shrink-0 transition-all duration-300 z-30 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div>
          {/* Brand Header (Light Background -> Black Monochrome Primary Logo) */}
          <div className="p-4 border-b border-admin-border flex items-center justify-between">
            {!collapsed ? (
              <Link href="/dashboard" className="flex flex-col items-start min-w-0">
                <AuctionOSLogo variant="mono" size="sm" />
                <span className="text-[10px] font-bold text-gray-500 block mt-1 tracking-wide truncate max-w-[165px]">
                  {user?.organization?.name || 'Official Auction Platform'}
                </span>
              </Link>
            ) : (
              <Link href="/dashboard" className="mx-auto">
                <AuctionOSLogo variant="mark" size="sm" />
              </Link>
            )}

            <button
              onClick={() => setCollapsed(!collapsed)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors hidden md:block"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1">
            {!collapsed && (
              <div className="text-[10px] font-bold uppercase tracking-wider text-admin-muted px-3 py-2">
                Tournament Hub
              </div>
            )}

            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    item.active
                      ? 'bg-brand-50 text-brand-600 shadow-xs'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  } ${collapsed ? 'justify-center px-0' : ''}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${item.active ? 'text-brand-500' : 'text-gray-400'}`} />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}

            {/* Live Auction Broadcast Links */}
            {auctionId && (
              <>
                {!collapsed && (
                  <div className="text-[10px] font-bold uppercase tracking-wider text-admin-muted px-3 pt-5 pb-2">
                    Live Broadcast Hub
                  </div>
                )}
                <div className="space-y-1 pt-1">
                  {user?.role !== 'TEAM_OWNER' && (
                    <Link
                      href={`/auctions/${auctionId}/auctioneer`}
                      target="_blank"
                      title={collapsed ? 'Auctioneer Console' : undefined}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-black bg-slate-950 text-white hover:bg-black transition-all shadow-md shadow-slate-950/20 ${
                        collapsed ? 'justify-center px-0' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Gavel className="w-4 h-4 text-purple-400 shrink-0" />
                        {!collapsed && <span>Host Console</span>}
                      </div>
                      {!collapsed && <ExternalLink className="w-3.5 h-3.5 text-gray-500" />}
                    </Link>
                  )}

                  <Link
                    href={`/auctions/${auctionId}/owner`}
                    target="_blank"
                    title={collapsed ? 'Franchise Console' : undefined}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold bg-blue-950 text-white hover:bg-blue-900 transition-all ${
                      collapsed ? 'justify-center px-0' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Users className="w-4 h-4 text-sky-400 shrink-0" />
                      {!collapsed && <span>Franchise Console</span>}
                    </div>
                    {!collapsed && <ExternalLink className="w-3.5 h-3.5 text-blue-300" />}
                  </Link>

                  <Link
                    href={`/display/${auctionId}`}
                    target="_blank"
                    title={collapsed ? 'Projector Display' : undefined}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:bg-blue-50 hover:text-blue-700 transition-colors ${
                      collapsed ? 'justify-center px-0' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Tv className="w-4 h-4 text-blue-500 shrink-0" />
                      {!collapsed && <span>Projector (4K)</span>}
                    </div>
                    {!collapsed && <ExternalLink className="w-3.5 h-3.5 text-gray-400" />}
                  </Link>
                </div>
              </>
            )}
          </nav>
        </div>

        {/* User Footer with Full Logout Flow */}
        <div className="p-3 border-t border-admin-border bg-gray-50/60">
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} gap-2`}>
            {!collapsed && (
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-brand-100 to-indigo-100 text-brand-700 flex items-center justify-center font-black text-xs shrink-0 border border-brand-200">
                  {user?.fullName?.charAt(0) || 'U'}
                </div>
                <div className="truncate">
                  <p className="text-xs font-bold text-admin-text truncate">{user?.fullName || 'Organizer'}</p>
                  <p className="text-[10px] text-gray-400 truncate">{user?.role || 'ORGANIZER'}</p>
                </div>
              </div>
            )}

            <button
              onClick={() => setShowLogoutDialog(true)}
              title="Sign Out of AuctionOS"
              className="p-2 text-gray-400 hover:text-red-600 rounded-xl hover:bg-red-50 transition-colors shrink-0"
              aria-label="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="p-4 border-b border-admin-border flex items-center justify-between gap-2">
                <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex flex-col items-start min-w-0">
                  <AuctionOSLogo variant="mono" size="sm" />
                  <span className="text-[10px] font-bold text-gray-500 block mt-1 tracking-wide truncate max-w-[180px]">
                    {user?.organization?.name || 'Official Auction Platform'}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 hover:text-gray-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-admin-muted px-3 py-2">
                  Tournament Hub
                </div>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-3 py-3 rounded-xl text-xs font-bold transition-all min-h-[44px] ${
                        item.active
                          ? 'bg-brand-50 text-brand-600 shadow-xs'
                          : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${item.active ? 'text-brand-500' : 'text-gray-400'}`} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}

                {auctionId && (
                  <>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-admin-muted px-3 pt-4 pb-2">
                      Live Broadcast Hub
                    </div>
                    <div className="space-y-1.5 pt-1">
                      {user?.role !== 'TEAM_OWNER' && (
                        <Link
                          href={`/auctions/${auctionId}/auctioneer`}
                          onClick={() => setMobileOpen(false)}
                          className="flex items-center justify-between px-3 py-3 rounded-xl text-xs font-black bg-slate-950 text-white min-h-[44px]"
                        >
                          <div className="flex items-center gap-2.5">
                            <Gavel className="w-4 h-4 text-purple-400 shrink-0" />
                            <span>Host Console</span>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
                        </Link>
                      )}
                      <Link
                        href={`/auctions/${auctionId}/owner`}
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-between px-3 py-3 rounded-xl text-xs font-bold bg-blue-950 text-white min-h-[44px]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Users className="w-4 h-4 text-sky-400 shrink-0" />
                          <span>Franchise Console</span>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-blue-300" />
                      </Link>
                      <Link
                        href={`/display/${auctionId}`}
                        onClick={() => setMobileOpen(false)}
                        className="flex items-center justify-between px-3 py-3 rounded-xl text-xs font-bold text-gray-700 hover:bg-blue-50 hover:text-blue-700 min-h-[44px]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Tv className="w-4 h-4 text-blue-500 shrink-0" />
                          <span>Projector (4K)</span>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
                      </Link>
                    </div>
                  </>
                )}
              </nav>
            </div>

            <div className="p-3 border-t border-admin-border bg-gray-50/60">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-brand-100 to-indigo-100 text-brand-700 flex items-center justify-center font-black text-xs shrink-0 border border-brand-200">
                    {user?.fullName?.charAt(0) || 'U'}
                  </div>
                  <div className="truncate">
                    <p className="text-xs font-bold text-admin-text truncate">{user?.fullName || 'Organizer'}</p>
                    <p className="text-[10px] text-gray-400 truncate">{user?.role || 'ORGANIZER'}</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    setShowLogoutDialog(true);
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-500 hover:text-red-600 rounded-xl hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                  aria-label="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Logout Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showLogoutDialog}
        onClose={() => setShowLogoutDialog(false)}
        onConfirm={handleConfirmLogout}
        title="Sign Out of AuctionOS"
        description="Are you sure you want to end your current session? You will be redirected to the sign-in portal."
        confirmLabel="Sign Out"
        cancelLabel="Stay Signed In"
        variant="danger"
        iconType="logout"
        isLoading={isLoggingOut}
      />
    </>
  );
}
