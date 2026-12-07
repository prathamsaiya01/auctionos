'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { TournamentWizard } from '@/components/tournaments/TournamentWizard';

export default function EditTournamentWizardPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const { data: tournament, isLoading } = useQuery({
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
          title={tournament ? `Configure: ${tournament.name}` : 'Tournament Setup'}
          subtitle="Update tournament branding, categories, Universal Purse rules, franchises & player showcase"
          breadcrumbs={[
            { label: 'Tournaments', href: '/dashboard' },
            { label: tournament?.name || 'Tournament', href: `/tournaments/${tournamentId}` },
            { label: 'Setup Wizard' }
          ]}
        />

        <div className="p-6 md:p-8 max-w-6xl w-full mx-auto">
          {isLoading ? (
            <div className="p-12 text-center text-xs font-bold text-slate-500">Loading tournament setup...</div>
          ) : tournament ? (
            <TournamentWizard existingTournament={tournament} />
          ) : (
            <div className="p-8 text-center text-xs font-bold text-rose-600">Tournament not found or unauthorized.</div>
          )}
        </div>
      </main>
    </div>
  );
}
