'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { Button } from '@/components/ui/Button';
import { MetricCard } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { EmptyState, SkeletonCard } from '@/components/ui/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { TeamShield } from '@/components/ui/TeamShield';
import {
  Trophy,
  Users,
  UserCheck,
  Plus,
  ArrowRight,
  Calendar,
  MapPin,
  Gavel,
  ShieldAlert,
  Tv,
  Sparkles,
  FileSpreadsheet,
  Clock,
  TrendingUp,
  Layers
} from 'lucide-react';

export default function DashboardPage() {
  const { user } = useAuthStore();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTourName, setNewTourName] = useState('');
  const [newTourSport, setNewTourSport] = useState('Cricket');
  const [newTourPurse, setNewTourPurse] = useState(50000);
  const [newMinSquad, setNewMinSquad] = useState(5);
  const [newMaxSquad, setNewMaxSquad] = useState(15);
  const [newLocation, setNewLocation] = useState('Wankhede Stadium, Mumbai');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { data: tournamentsData, isLoading, refetch } = useQuery({
    queryKey: ['tournaments'],
    queryFn: async () => {
      const res: any = await api.get('/tournaments');
      return res.data;
    }
  });

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const orgs: any = await api.get('/organizations');
      const orgId = orgs.data?.[0]?.id;

      if (!orgId) {
        alert('No organization found. Please seed or create an organization first.');
        return;
      }

      await api.post('/tournaments', {
        organizationId: orgId,
        name: newTourName,
        sport: newTourSport,
        initialPurse: Number(newTourPurse),
        location: newLocation,
        season: '2027',
        minSquadSize: Number(newMinSquad),
        maxSquadSize: Number(newMaxSquad)
      });

      setShowCreateModal(false);
      setNewTourName('');
      refetch();
    } catch (err: any) {
      alert(err.message || 'Error creating tournament');
    } finally {
      setIsSubmitting(false);
    }
  };

  const tournaments = tournamentsData || [];

  const totalTeams = tournaments.reduce((acc: number, t: any) => acc + (t._count?.teams || 0), 0);
  const totalPlayers = tournaments.reduce((acc: number, t: any) => acc + (t._count?.players || 0), 0);
  const totalAuctions = tournaments.reduce((acc: number, t: any) => acc + (t._count?.auctions || 0), 0);

  const primaryAuctionId = tournaments[0]?.auctions?.[0]?.id || '91cb7a6d-7f5f-43b5-827e-7862ccb5735e';
  const isOwner = user?.role === 'TEAM_OWNER';
  const isAuctioneer = user?.role === 'AUCTIONEER';

  return (
    <div className="flex min-h-screen bg-admin-bg">
      <AdminSidebar tournamentId={tournaments[0]?.id} auctionId={primaryAuctionId} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Tournament Management Hub"
          subtitle="Directory and live analytics for all sports franchise tournaments"
          actions={
            !isOwner ? (
              <Button
                variant="primary"
                size="sm"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setShowCreateModal(true)}
              >
                Create Tournament
              </Button>
            ) : null
          }
        />

        <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto w-full">
          {/* Welcome Banner Card - Role Adaptive */}
          <div className="relative rounded-3xl bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-950 p-8 text-white shadow-xl overflow-hidden border border-blue-900/40">
            <div className="relative z-10 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-500/15 backdrop-blur-md rounded-full text-xs font-black uppercase tracking-wider text-blue-300 border border-blue-400/20 mb-3">
                {isOwner ? (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    <span>Franchise Owner Workspace</span>
                  </>
                ) : isAuctioneer ? (
                  <>
                    <Gavel className="w-3.5 h-3.5 text-red-400" />
                    <span>Live Auctioneer Desk</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                    <span>Premier Sports Tech SaaS • Gokul Cup 2027</span>
                  </>
                )}
              </div>
              <h2 className="text-2xl md:text-3xl font-black tracking-tight leading-tight">
                {isOwner
                  ? `Welcome, ${user?.fullName || 'Franchise Owner'}`
                  : isAuctioneer
                  ? `Welcome, ${user?.fullName || 'Lead Auctioneer'}`
                  : `Tournament Operations Hub`}
              </h2>
              <p className="text-blue-100/80 text-xs md:text-sm mt-1.5 leading-relaxed font-medium">
                {isOwner
                  ? 'Access your private franchise workspace, analyze player market values, review remaining purse calculations, and place live bids during auction sessions.'
                  : isAuctioneer
                  ? 'Full control over lot progression, countdown timer sync, hammer confirmations, undo actions, and instant social media SOLD poster generation.'
                  : "Here's what's happening across your cricket tournaments. Manage franchise purses, conduct real-time multiplayer auctions, and broadcast live 4K streams."}
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-6">
                {isOwner ? (
                  <>
                    <Link href={`/auctions/${primaryAuctionId}/owner`}>
                      <Button
                        variant="primary"
                        size="sm"
                        className="bg-blue-600 hover:bg-blue-500 text-white font-black shadow-lg shadow-blue-600/30"
                        icon={<ShieldAlert className="w-4 h-4" />}
                      >
                        Launch Franchise Console
                      </Button>
                    </Link>
                    <Link href={`/display/${primaryAuctionId}`} target="_blank">
                      <Button
                        variant="outline"
                        size="sm"
                        className="bg-white/10 hover:bg-white/20 text-white border-white/20 backdrop-blur-xs"
                        icon={<Tv className="w-4 h-4" />}
                      >
                        Audience 4K Stream
                      </Button>
                    </Link>
                  </>
                ) : isAuctioneer ? (
                  <>
                    <Link href={`/auctions/${primaryAuctionId}/auctioneer`}>
                      <Button
                        variant="primary"
                        size="sm"
                        className="bg-red-600 hover:bg-red-500 text-white font-black shadow-lg shadow-red-600/30"
                        icon={<Gavel className="w-4 h-4" />}
                      >
                        Launch Host Console
                      </Button>
                    </Link>
                    <Link href={`/display/${primaryAuctionId}`} target="_blank">
                      <Button
                        variant="outline"
                        size="sm"
                        className="bg-white/10 hover:bg-white/20 text-white border-white/20 backdrop-blur-xs"
                        icon={<Tv className="w-4 h-4" />}
                      >
                        Spectator 4K View
                      </Button>
                    </Link>
                  </>
                ) : (
                  <>
                    <Button
                      variant="dark"
                      size="sm"
                      onClick={() => setShowCreateModal(true)}
                      icon={<Plus className="w-4 h-4" />}
                    >
                      New Tournament
                    </Button>
                    <Link href={`/auctions/${primaryAuctionId}/auctioneer`}>
                      <Button
                        variant="primary"
                        size="sm"
                        className="bg-blue-600 hover:bg-blue-500 text-white font-bold"
                        icon={<Gavel className="w-4 h-4" />}
                      >
                        Host Desk
                      </Button>
                    </Link>
                    <Link href={`/auctions/${primaryAuctionId}/owner`}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="bg-white/10 hover:bg-white/20 text-white border-white/20"
                        icon={<ShieldAlert className="w-4 h-4" />}
                      >
                        Franchise Console
                      </Button>
                    </Link>
                    <Link href={`/display/${primaryAuctionId}`} target="_blank">
                      <Button
                        variant="outline"
                        size="sm"
                        className="bg-white/10 hover:bg-white/20 text-white border-white/20"
                        icon={<Tv className="w-4 h-4" />}
                      >
                        Projector
                      </Button>
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Subtle background glow */}
            <div className="absolute right-0 bottom-0 top-0 w-96 bg-gradient-to-l from-blue-500/10 to-transparent pointer-events-none hidden lg:block" />
          </div>

          {/* Key Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <MetricCard
              label="Tournaments"
              value={tournaments.length}
              subtitle="Active leagues"
              icon={<Trophy className="w-5 h-5" />}
              colorTheme="violet"
            />
            <MetricCard
              label="Franchise Teams"
              value={totalTeams}
              subtitle="Across all leagues"
              icon={<Users className="w-5 h-5" />}
              colorTheme="blue"
            />
            <MetricCard
              label="Registered Players"
              value={totalPlayers}
              subtitle="Verified cricketers"
              icon={<UserCheck className="w-5 h-5" />}
              colorTheme="emerald"
            />
            <MetricCard
              label="Auctions Ready"
              value={totalAuctions}
              subtitle="Live sync active"
              icon={<Gavel className="w-5 h-5" />}
              colorTheme="amber"
            />
          </div>

          {/* Tournaments Grid Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-admin-text tracking-tight">Active Tournaments</h3>
                <p className="text-xs text-admin-muted">Manage roster, franchise owners, and auction stage</p>
              </div>
              <Badge variant="neutral" size="sm">
                {tournaments.length} registered
              </Badge>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
            ) : tournaments.length === 0 ? (
              <EmptyState
                icon={<Trophy className="w-8 h-8" />}
                title="No Tournaments Created Yet"
                description="Get started by setting up your first cricket tournament, configuring franchise purse limits, and importing player rosters."
                actionLabel="Create Tournament"
                onAction={() => setShowCreateModal(true)}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {tournaments.map((tournament: any) => {
                  const tAuctionId = tournament.auctions?.[0]?.id || primaryAuctionId;
                  return (
                    <div
                      key={tournament.id}
                      className="bg-white rounded-3xl border border-admin-border/80 shadow-xs hover:shadow-premium hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between overflow-hidden group"
                    >
                      <div className="p-6">
                        <div className="flex items-center justify-between mb-3">
                          <span className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider bg-brand-50 text-brand-600 rounded-full border border-brand-100">
                            {tournament.sport} • Season {tournament.season}
                          </span>
                          <Badge
                            variant={tournament.status === 'AUCTION_LIVE' ? 'live' : 'success'}
                            size="xs"
                            dot
                          >
                            {tournament.status.replace('_', ' ')}
                          </Badge>
                        </div>

                        <h4 className="text-lg font-black text-admin-text leading-snug group-hover:text-brand-600 transition-colors">
                          {tournament.name}
                        </h4>
                        <p className="text-xs text-admin-muted mt-1.5 line-clamp-2 leading-relaxed">
                          {tournament.description || 'Premier competitive player auction and league management.'}
                        </p>

                        <div className="mt-4 pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
                          <div className="flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-brand-500" />
                            <span className="font-bold text-gray-900">{tournament._count?.teams || 0}</span> Teams
                          </div>
                          <div className="flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-emerald-500" />
                            <span className="font-bold text-gray-900">{tournament._count?.players || 0}</span> Players
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Gavel className="w-4 h-4 text-purple-500" />
                            <span className="font-bold text-gray-900">{tournament._count?.auctions || 0}</span> Auctions
                          </div>
                        </div>

                        {/* Live Consoles Action Strip */}
                        <div className="mt-4 pt-3 border-t border-gray-100/80">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block mb-2">Live Experiences</span>
                          <div className="grid grid-cols-3 gap-1.5">
                            <Link
                              href={`/auctions/${tAuctionId}/auctioneer`}
                              className="px-2 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-red-200/60 transition-colors"
                              title="Launch Host / Auctioneer Control Centre"
                            >
                              <Gavel className="w-3 h-3 text-red-600" />
                              <span>Host</span>
                            </Link>
                            <Link
                              href={`/auctions/${tAuctionId}/owner`}
                              className="px-2 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-blue-200/60 transition-colors"
                              title="Launch Franchise Owner Live Workspace"
                            >
                              <ShieldAlert className="w-3 h-3 text-blue-600" />
                              <span>Owner</span>
                            </Link>
                            <Link
                              href={`/display/${tAuctionId}`}
                              target="_blank"
                              className="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 border border-slate-200 transition-colors"
                              title="Open 4K Spectator Stream in New Tab"
                            >
                              <Tv className="w-3 h-3 text-slate-700" />
                              <span>4K TV</span>
                            </Link>
                          </div>
                        </div>
                      </div>

                      <div className="p-4 bg-gray-50/70 border-t border-admin-border flex items-center justify-between">
                        <Link
                          href={`/tournaments/${tournament.id}`}
                          className="text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1 transition-colors"
                        >
                          <span>Manage Hub</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>

                        <div className="flex items-center gap-2">
                          <Link
                            href={`/tournaments/${tournament.id}/teams`}
                            className="px-2.5 py-1.5 bg-white border border-gray-200 hover:border-gray-300 rounded-xl text-[11px] font-bold text-gray-700 shadow-2xs hover:bg-gray-50 transition-colors"
                          >
                            Teams
                          </Link>
                          <Link
                            href={`/tournaments/${tournament.id}/players`}
                            className="px-2.5 py-1.5 bg-white border border-gray-200 hover:border-gray-300 rounded-xl text-[11px] font-bold text-gray-700 shadow-2xs hover:bg-gray-50 transition-colors"
                          >
                            Players
                          </Link>
                          <Link
                            href={`/tournaments/${tournament.id}/import`}
                            className="px-2.5 py-1.5 bg-white border border-gray-200 hover:border-gray-300 rounded-xl text-[11px] font-bold text-gray-700 shadow-2xs hover:bg-gray-50 transition-colors"
                          >
                            Import
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Create Tournament Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create New Tournament"
        subtitle="Configure a new franchise league, initial purse rules and player limits."
        maxWidth="md"
      >
        <form onSubmit={handleCreateTournament} className="space-y-4">
          <Input
            label="Tournament Name"
            required
            value={newTourName}
            onChange={(e) => setNewTourName(e.target.value)}
            placeholder="e.g. Bangalore Premier League 2027"
          />

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Sport"
              value={newTourSport}
              onChange={(e) => setNewTourSport(e.target.value)}
            >
              <option value="Cricket">Cricket</option>
              <option value="Football">Football</option>
              <option value="Badminton">Badminton</option>
              <option value="Kabaddi">Kabaddi</option>
            </Select>

            <Input
              label="Initial Purse (₹)"
              type="number"
              required
              min="1000"
              value={newTourPurse}
              onChange={(e) => setNewTourPurse(Number(e.target.value))}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Min Squad Size"
              type="number"
              min="1"
              value={newMinSquad}
              onChange={(e) => setNewMinSquad(Number(e.target.value))}
            />
            <Input
              label="Max Squad Size"
              type="number"
              min="1"
              value={newMaxSquad}
              onChange={(e) => setNewMaxSquad(Number(e.target.value))}
            />
          </div>

          <Input
            label="Tournament Venue"
            value={newLocation}
            onChange={(e) => setNewLocation(e.target.value)}
            placeholder="e.g. Wankhede Stadium, Mumbai"
          />

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-admin-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCreateModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSubmitting}
            >
              Create Tournament
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
