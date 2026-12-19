'use client';

import React from 'react';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { TournamentWizard } from '@/components/tournaments/TournamentWizard';

export default function NewTournamentPage() {
  return (
    <div className="flex min-h-screen royal-stage-bg text-[#FFF7E6]">
      <AdminSidebar />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Create New Tournament"
          subtitle="6-step multi-tournament setup wizard with Universal Purse, categories, custom fields & Excel import"
          breadcrumbs={[
            { label: 'Tournaments', href: '/dashboard' },
            { label: 'Create Tournament' }
          ]}
        />

        <div className="p-6 md:p-8 max-w-6xl w-full mx-auto">
          <TournamentWizard />
        </div>
      </main>
    </div>
  );
}
