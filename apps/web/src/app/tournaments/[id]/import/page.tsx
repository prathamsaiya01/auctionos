'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { TournamentImportCentre } from '@/components/imports/TournamentImportCentre';

export default function ExcelImportPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const { data: tournament, refetch } = useQuery({
    queryKey: ['tournament', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId
  });

  return (
    <div className="flex min-h-screen royal-stage-bg text-[#FFF7E6]">
      <AdminSidebar tournamentId={tournamentId} auctionId={tournament?.auctions?.[0]?.id} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Tournament Excel Import Centre"
          subtitle="Download separate Franchise & Player workbooks, validate uploads, and commit cleanly"
          breadcrumbs={[
            { label: 'Tournaments', href: '/dashboard' },
            { label: tournament?.name || 'Tournament', href: `/tournaments/${tournamentId}` },
            { label: 'Excel Import' }
          ]}
        />

        <div className="p-4 sm:p-6 md:p-8 max-w-6xl w-full mx-auto">
          <TournamentImportCentre
            tournamentId={tournamentId}
            onImportComplete={() => refetch()}
          />
        </div>
      </main>
    </div>
  );
}
