'use client';

import React from 'react';
import Link from 'next/link';
import { Shield, Lock, Gavel, ArrowRight, ArrowLeft } from 'lucide-react';
import { RoyalStageBackdrop } from '@/components/ui/RoyalPrimitives';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';

export default function RegisterPage() {
  return (
    <div className="min-h-screen royal-stage-bg text-royal-brown flex items-center justify-center p-4 relative overflow-hidden">
      <RoyalStageBackdrop />

      <div className="max-w-lg w-full parchment-surface border-2 border-royal-gold rounded-3xl p-7 sm:p-9 shadow-2xl relative z-10 text-center space-y-6">
        <div className="flex justify-center">
          <AuctionOSLogo variant="color" size="md" />
        </div>

        <div className="w-14 h-14 mx-auto rounded-2xl bg-royal-maroon text-royal-antique border border-royal-gold flex items-center justify-center shadow-md">
          <Lock className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <span className="px-3 py-1 rounded-full bg-royal-gold/25 border border-royal-borderGold text-[10px] font-black uppercase tracking-widest text-royal-brown inline-block">
            Host-Provisioned Access Only
          </span>
          <h1 className="text-2xl font-black tracking-tight text-royal-brown">
            Public Registration Disabled
          </h1>
          <p className="text-xs sm:text-sm text-admin-muted leading-relaxed">
            Franchise owner accounts are created directly by the Tournament Host. There is no self-service signup or OTP registration.
          </p>
        </div>

        <div className="bg-royal-softCream border border-royal-borderGold/60 rounded-2xl p-4 text-left text-xs text-admin-muted space-y-1.5">
          <p className="font-bold text-royal-brown">Already received credentials from the Host?</p>
          <p>Sign in via Franchise Owner Login using your assigned email and temporary password to set your personal password and select your franchise.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <Link href="/owner/login" className="flex-1">
            <button className="w-full py-3 px-4 bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream border border-royal-gold font-black text-xs uppercase tracking-wider rounded-xl shadow-lg flex items-center justify-center gap-2 transition-all">
              <Shield className="w-4 h-4" />
              <span>Owner Login</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </Link>

          <Link href="/host/login" className="flex-1">
            <button className="w-full py-3 px-4 btn-royal-crimson font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all">
              <Gavel className="w-4 h-4 text-royal-antique" />
              <span>Host Login</span>
            </button>
          </Link>
        </div>

        <div className="pt-2 border-t border-royal-borderGold/40">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-admin-muted hover:text-royal-red transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Continue as Public Guest</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
