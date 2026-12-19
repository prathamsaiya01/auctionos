'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  Users,
  CheckCircle2,
  Clock,
  BarChart3,
  FileText,
  ArrowRight
} from 'lucide-react';

interface AdminPlayerSummary {
  totalPlayers: number;
  completedProfiles: number;
  incompleteProfiles: number;
  missingStatistics: number;
  notesPending: number;
}

export function PreAuctionPlayerManagementCard() {
  const { data: summary, isLoading } = useQuery<AdminPlayerSummary>({
    queryKey: ['players-admin-summary'],
    queryFn: async () => {
      const res: any = await api.get('/players/admin/summary');
      return res.data;
    }
  });

  const stats = [
    {
      label: 'Total Registered Players',
      value: summary?.totalPlayers ?? 0,
      icon: Users,
      tone: 'text-slate-800 bg-slate-100 border-slate-200'
    },
    {
      label: 'Completed Profiles',
      value: summary?.completedProfiles ?? 0,
      icon: CheckCircle2,
      tone: 'text-emerald-800 bg-emerald-50 border-emerald-200'
    },
    {
      label: 'Incomplete Profiles',
      value: summary?.incompleteProfiles ?? 0,
      icon: Clock,
      tone: 'text-amber-800 bg-amber-50 border-amber-200'
    },
    {
      label: 'Missing Statistics',
      value: summary?.missingStatistics ?? 0,
      icon: BarChart3,
      tone: 'text-sky-800 bg-sky-50 border-sky-200'
    },
    {
      label: 'Additional Notes Pending',
      value: summary?.notesPending ?? 0,
      icon: FileText,
      tone: 'text-rose-800 bg-rose-50 border-rose-200'
    }
  ];

  return (
    <section
      aria-label="Pre-Auction Player Management"
      className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-700">
            Pre-Auction Preparation
          </div>
          <h3 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 uppercase">
            PLAYER MANAGEMENT
          </h3>
          <p className="text-xs sm:text-sm text-slate-600">
            Review, complete and manage player profiles before the auction.
          </p>
        </div>

        <Link
          href="/players"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-xs transition-all shrink-0"
        >
          <span>Manage Players</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-slate-600 block leading-tight">
                  {item.label}
                </span>
                <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-1 block">
                  {isLoading ? '—' : item.value}
                </span>
              </div>
              <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${item.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
