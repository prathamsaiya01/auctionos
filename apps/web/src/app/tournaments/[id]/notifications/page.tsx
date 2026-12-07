'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { MetricCard } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  Bell,
  CheckCircle2,
  AlertCircle,
  Clock,
  RotateCcw,
  MessageSquare,
  Mail,
  Send,
  Smartphone,
  RefreshCw
} from 'lucide-react';

export default function NotificationsDeliveryPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const { data: reportData, isLoading, refetch } = useQuery({
    queryKey: ['notifications', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/notifications/delivery-report?tournamentId=${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId,
    refetchInterval: 4000 // auto-refresh to see real-time delivery
  });

  const handleRetry = async (notificationId: string) => {
    try {
      await api.post(`/notifications/${notificationId}/retry`);
      refetch();
    } catch (err: any) {
      alert(err.message || 'Error retrying notification');
    }
  };

  const stats = reportData?.stats || { total: 0, delivered: 0, failed: 0, pending: 0 };
  const notifications = reportData?.notifications || [];

  return (
    <div className="flex min-h-screen royal-stage-bg text-[#FFF7E6]">
      <AdminSidebar tournamentId={tournamentId} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Automated Player Communications"
          subtitle="Real-time delivery log for Meta WhatsApp Cloud API, Email, and SMS auction notifications"
          actions={
            <Button
              variant="outline"
              size="sm"
              icon={RefreshCw}
              onClick={() => refetch()}
            >
              Refresh Logs
            </Button>
          }
        />

        <div className="p-4 sm:p-8 space-y-6">
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <MetricCard
              title="Total Dispatches"
              value={stats.total}
              icon={Send}
              iconColor="text-[#8D1619]"
              iconBg="bg-[#8D1619]/10"
            />
            <MetricCard
              title="Delivered Successfully"
              value={stats.delivered}
              icon={CheckCircle2}
              iconColor="text-[#075C4C]"
              iconBg="bg-[#075C4C]/12"
            />
            <MetricCard
              title="Failed / Bounced"
              value={stats.failed}
              icon={AlertCircle}
              iconColor="text-[#8D1619]"
              iconBg="bg-[#8D1619]/12"
            />
            <MetricCard
              title="Queued / Processing"
              value={stats.pending}
              icon={Clock}
              iconColor="text-[#9A5B13]"
              iconBg="bg-[#B77B28]/15"
            />
          </div>

          {/* Notifications Log Table */}
          <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/75 shadow-xl overflow-hidden text-[#452016]">
            <div className="p-5 border-b border-[#B77B28]/35 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-display text-base font-black uppercase tracking-wide text-[#452016]">Outbox &amp; Delivery Receipts</span>
                <p className="text-xs text-[#6E3B1F] mt-0.5">Automated transaction alerts sent directly to cricketers&apos; WhatsApp &amp; email</p>
              </div>
              <span className="text-xs text-[#075C4C] font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#075C4C] animate-pulse" />
                <span>Auto-refreshes every 4s</span>
              </span>
            </div>

            {isLoading ? (
              <div className="p-12 text-center text-xs font-semibold text-[#6E3B1F]">Loading delivery logs...</div>
            ) : notifications.length === 0 ? (
              <div className="p-12 text-center text-xs text-[#6E3B1F]">
                No notification receipts logged yet. When players are sold in the auction room, WhatsApp and Email congratulatory messages will be dispatched and logged here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FFF3D6] text-[#6E3B1F] font-bold uppercase tracking-wider border-b border-[#B77B28]/40">
                    <tr>
                      <th className="py-3.5 px-5">Player</th>
                      <th className="py-3.5 px-4">Channel</th>
                      <th className="py-3.5 px-4">Recipient Destination</th>
                      <th className="py-3.5 px-4">Message Summary</th>
                      <th className="py-3.5 px-4">Delivery Status</th>
                      <th className="py-3.5 px-4">Timestamp</th>
                      <th className="py-3.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#B77B28]/20 bg-[#FFFDF7]/75">
                    {notifications.map((n: any) => (
                      <tr key={n.id} className="hover:bg-[#FFFDF7] transition-colors">
                        <td className="py-3 px-5 font-black text-[#452016]">{n.player?.fullName || 'Tournament User'}</td>

                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                            n.channel === 'WHATSAPP'
                              ? 'bg-[#075C4C]/12 text-[#075C4C] border-[#075C4C]/35'
                              : n.channel === 'EMAIL'
                              ? 'bg-[#B77B28]/15 text-[#7A4910] border-[#B77B28]/45'
                              : 'bg-[#8D1619]/12 text-[#8D1619] border-[#8D1619]/35'
                          }`}>
                            {n.channel === 'WHATSAPP' ? (
                              <Smartphone className="w-3 h-3 text-[#075C4C]" />
                            ) : (
                              <Mail className="w-3 h-3 text-[#9A5B13]" />
                            )}
                            {n.channel}
                          </span>
                        </td>

                        <td className="py-3 px-4 font-mono font-medium text-[#452016]">{n.recipient}</td>

                        <td className="py-3 px-4 text-[#6E3B1F] max-w-xs truncate">{n.message}</td>

                        <td className="py-3 px-4">
                          <Badge
                            variant={
                              n.status === 'DELIVERED'
                                ? 'success'
                                : n.status === 'FAILED'
                                ? 'danger'
                                : 'warning'
                            }
                            size="sm"
                          >
                            {n.status}
                          </Badge>
                        </td>

                        <td className="py-3 px-4 text-[#6E3B1F] text-[11px] tabular-nums">
                          {new Date(n.createdAt).toLocaleTimeString()}
                        </td>

                        <td className="py-3 px-5 text-right">
                          {n.status === 'FAILED' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={RotateCcw}
                              onClick={() => handleRetry(n.id)}
                            >
                              Retry
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
