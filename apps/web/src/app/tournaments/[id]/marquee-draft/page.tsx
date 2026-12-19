'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { MarqueeHostStudio } from '@/components/marquee/MarqueeHostStudio';

export default function TournamentMarqueeDraftPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const { data: tournament } = useQuery({
    queryKey: ['tournament', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId
  });

  const primaryAuctionId = tournament?.auctions?.[0]?.id;

  return (
    <div className="flex min-h-screen bg-admin-bg">
      <AdminSidebar tournamentId={tournamentId} auctionId={primaryAuctionId} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Mystery Marquee Player Draft"
          subtitle="Configure hidden marquee players, draw random order, monitor turn-based selection & trigger Grand Reveal"
          breadcrumbs={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: tournament?.name || 'Tournament', href: `/tournaments/${tournamentId}` },
            { label: 'Marquee Draft' }
          ]}
        />

        <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full min-w-0 overflow-x-hidden">
          <MarqueeHostStudio tournamentId={tournamentId} />
        </div>
      </main>
    </div>
  );
}
