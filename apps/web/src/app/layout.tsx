import React from 'react';
import type { Metadata } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/layout/ClientProviders';

export const metadata: Metadata = {
  title: 'AuctionOS — Official Royal Cricket Auction & Tournament Platform',
  description: 'Every Bid. Every Player. Every Tournament. One Royal Auction Platform.',
  icons: {
    icon: '/icon.png',
    apple: '/apple-icon.png'
  },
  openGraph: {
    title: 'AuctionOS — Official Cricket Auction Platform',
    description: 'Live Cricket Player Auctions, Broadcast Overlays & Franchise Intelligence.',
    images: ['/images/brand/auctionos-logo-color.png']
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/images/brand/auctionos-logo-color.png']
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;900&family=Oswald:wght@500;600;700&family=Poppins:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-royal-maroon text-royal-brown min-h-screen antialiased selection:bg-royal-gold/30 selection:text-royal-burgundy">
        <ClientProviders>{children}</ClientProviders>
      </body>
    </html>
  );
}
