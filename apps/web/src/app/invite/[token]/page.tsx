'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Trophy, ShieldCheck, Users, Check, ArrowRight, Lock, Sparkles } from 'lucide-react';
import { RoyalStageBackdrop } from '@/components/ui/RoyalPrimitives';

export default function InviteAcceptPage() {
  const params = useParams();
  const token = params?.token as string;
  const router = useRouter();

  const { user, token: authToken, setAuth } = useAuthStore();

  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: invite, isLoading } = useQuery({
    queryKey: ['invitation', token],
    queryFn: async () => {
      const res: any = await api.get(`/invitations/${token}`);
      return res.data;
    },
    enabled: !!token
  });

  const handleAccept = async () => {
    setSubmitting(true);
    setError(null);
    try {
      // If user not authenticated, register / login with invite details
      if (!authToken) {
        if (!password) {
          setError('Please set a password to create your team owner account.');
          setSubmitting(false);
          return;
        }

        const authRes: any = await api.post('/auth/register', {
          fullName: invite.fullName,
          email: invite.email,
          password,
          role: 'TEAM_OWNER'
        });

        setAuth(authRes.data.user, authRes.data.token);
      }

      // Accept invitation
      await api.post(`/invitations/${token}/accept`);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Failed to accept invitation');
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen royal-stage-bg flex items-center justify-center p-4 relative">
        <RoyalStageBackdrop />
        <div className="relative z-10 parchment-surface px-6 py-4 rounded-2xl flex items-center gap-2.5 text-sm font-bold text-royal-brown">
          <div className="w-5 h-5 border-2 border-royal-gold border-t-royal-red rounded-full animate-spin" />
          <span>Verifying invitation credentials...</span>
        </div>
      </div>
    );
  }

  if (!invite) {
    return (
      <div className="min-h-screen royal-stage-bg flex items-center justify-center p-4 relative">
        <RoyalStageBackdrop />
        <div className="relative z-10 parchment-surface p-8 rounded-3xl shadow-xl max-w-md w-full text-center border-2 border-royal-gold">
          <p className="text-sm font-bold text-royal-error">Invitation not found or security token has expired.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen royal-stage-bg flex items-center justify-center p-4 relative">
      <RoyalStageBackdrop />
      <div className="relative z-10 max-w-md w-full parchment-surface rounded-3xl shadow-2xl border-2 border-royal-gold overflow-hidden">
        {/* Banner */}
        <div className="bg-gradient-to-br from-royal-maroon via-[#7C1217] to-royal-burgundy p-8 text-royal-softCream text-center relative overflow-hidden border-b-2 border-royal-gold">
          <div className="w-16 h-16 mx-auto mb-3.5 rounded-2xl bg-royal-emerald/85 border border-royal-antique flex items-center justify-center shadow-lg">
            <Trophy className="w-8 h-8 text-royal-antique" />
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest text-royal-antique">
            OFFICIAL FRANCHISE INVITATION
          </span>
          <h1 className="text-2xl font-display font-bold uppercase mt-1 tracking-tight text-royal-cream">{invite.tournament?.name || 'Tournament'}</h1>

          <div className="absolute -right-8 -bottom-8 w-32 h-32 rounded-full bg-royal-gold/10 blur-xl pointer-events-none" />
        </div>

        {/* Card Content */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="p-4 bg-royal-softCream rounded-2xl border border-royal-borderGold/70 flex items-center gap-4">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center font-black text-white text-base shadow-sm shrink-0 border border-royal-gold/60"
              style={{ backgroundColor: invite.team.color || '#650F13' }}
            >
              {invite.team.abbreviation}
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-admin-muted block tracking-wider">Assigned Franchise</span>
              <h3 className="font-black text-lg text-royal-brown leading-tight">{invite.team.name}</h3>
              <p className="text-xs text-royal-red font-bold mt-0.5">Role: {invite.role.replace(/_/g, ' ')}</p>
            </div>
          </div>

          <div className="text-xs text-admin-muted leading-relaxed font-medium">
            Welcome <span className="font-black text-royal-brown">{invite.fullName}</span>! You have been authorized by{' '}
            <span className="font-black text-royal-brown">{invite.invitedBy?.fullName || 'the tournament committee'}</span> to
            take ownership of <span className="font-bold text-royal-brown">{invite.team.name}</span> and participate in the live cricket player auction.
          </div>

          {error && (
            <div className="p-3 text-xs font-bold text-royal-maroon bg-red-100 border border-royal-red/40 rounded-xl">
              {error}
            </div>
          )}

          {!user && (
            <div className="space-y-1.5">
              <Input
                label="Set Your Account Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create password (min 6 characters)"
                icon={Lock}
                required
              />
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            loading={submitting}
            onClick={handleAccept}
            icon={ArrowRight}
          >
            {submitting ? 'Confirming Ownership...' : 'Accept Team Ownership & Proceed'}
          </Button>
        </div>
      </div>
    </div>
  );
}
