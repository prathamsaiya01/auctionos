'use client';

import React, { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isLoading } = useAuthStore();

  const isPublicRoute =
    pathname === '/' ||
    pathname === '/login' ||
    pathname === '/owner/login' ||
    pathname === '/host/login' ||
    pathname === '/register' ||
    pathname === '/leagues' ||
    pathname.startsWith('/leagues/') ||
    pathname.startsWith('/invite/') ||
    pathname.startsWith('/display/') ||
    pathname.startsWith('/overlay/') ||
    (pathname.startsWith('/marquee-draft/') && pathname.endsWith('/stage'));

  useEffect(() => {
    if (!isLoading && !token && !isPublicRoute) {
      const target = pathname && pathname !== '/' ? `?redirect=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login${target}`);
      return;
    }
    if (
      !isLoading &&
      token &&
      user?.role === 'TEAM_OWNER' &&
      user?.mustChangePassword &&
      pathname !== '/owner/onboarding' &&
      !isPublicRoute
    ) {
      router.replace('/owner/onboarding');
    }
  }, [token, user, isLoading, isPublicRoute, pathname, router]);

  if (isLoading && !isPublicRoute) {
    return (
      <div className="flex h-screen items-center justify-center royal-stage-bg">
        <div className="parchment-surface rounded-3xl px-8 py-7 flex flex-col items-center gap-4">
          <AuctionOSLogo variant="color" size="md" />
          <div className="w-9 h-9 border-4 border-royal-gold border-t-royal-red rounded-full animate-spin" />
          <p className="text-xs font-extrabold text-royal-brown uppercase tracking-wider">Authenticating AuctionOS Session...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
