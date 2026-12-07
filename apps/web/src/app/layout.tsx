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
        <title>AuctionOS — Official Royal Cricket Auction &amp; Tournament Platform</title>
        <meta name="description" content="Every Bid. Every Player. Every Tournament. One Royal Auction Platform." />
        <link rel="icon" type="image/png" href="/icon.png" />
        <link rel="apple-touch-icon" href="/apple-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;900&family=Oswald:wght@500;600;700&family=Poppins:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
        <meta property="og:title" content="AuctionOS — Official Cricket Auction Platform" />
        <meta property="og:description" content="Live Cricket Player Auctions, Broadcast Overlays &amp; Franchise Intelligence." />
        <meta property="og:image" content="/images/brand/auctionos-logo-color.png" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="/images/brand/auctionos-logo-color.png" />
      </head>
      <body className="bg-royal-maroon text-royal-brown min-h-screen antialiased selection:bg-royal-gold/30 selection:text-royal-burgundy">
        <QueryClientProvider client={queryClient}>
          <AuthGuard>
            {children}
          </AuthGuard>
        </QueryClientProvider>
      </body>
    </html>
  );
}
