'use client';

import React, { useEffect } from 'react';
import './globals.css';
import { useAuthStore } from '@/stores/authStore';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const loadFromStorage = useAuthStore((state) => state.loadFromStorage);

  useEffect(() => {
    loadFromStorage();
  }, [loadFromStorage]);

  return (
    <html lang="en">
      <head>
        <title>AuctionOS — Sports Player Auction &amp; Tournament Management SaaS</title>
        <meta name="description" content="Every Bid. Every Player. Every Tournament. One Platform." />
        <link rel="icon" type="image/png" href="/icon.png" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
        <meta property="og:title" content="AuctionOS — Official Cricket Auction Platform" />
        <meta property="og:description" content="Live Cricket Player Auctions, Broadcast Overlays &amp; Franchise Intelligence." />
        <meta property="og:image" content="/images/brand/auctionos-logo-color.png" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="/images/brand/auctionos-logo-color.png" />
      </head>
      <body className="bg-admin-bg text-admin-text min-h-screen antialiased">
        <QueryClientProvider client={queryClient}>
          <AuthGuard>
            {children}
          </AuthGuard>
        </QueryClientProvider>
      </body>
    </html>
  );
}
