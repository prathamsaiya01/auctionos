'use client';

import React from 'react';
import Link from 'next/link';
import { Shield, Lock, Gavel, ArrowRight, ArrowLeft } from 'lucide-react';

export default function RegisterPage() {
  return (
    <div className="min-h-screen bg-[#06152F] text-white flex items-center justify-center p-4 relative overflow-hidden">
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-32 left-1/4 w-[500px] h-[500px] bg-[#1677FF]/15 rounded-full blur-[140px]" />
        <div className="absolute -bottom-32 right-1/4 w-[500px] h-[500px] bg-[#F5C65A]/10 rounded-full blur-[140px]" />
      </div>

      <div className="max-w-lg w-full bg-[#0B2144]/95 backdrop-blur-xl rounded-3xl border border-blue-500/30 p-8 shadow-2xl relative z-10 text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#1677FF]/15 border border-[#1677FF]/40 flex items-center justify-center">
          <Lock className="w-8 h-8 text-[#1677FF]" />
        </div>

        <div className="space-y-2">
          <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-black uppercase tracking-widest text-[#F5C65A] inline-block">
            Host-Provisioned Access Only
          </span>
          <h1 className="text-2xl font-black tracking-tight text-white">
            Public Registration Disabled
          </h1>
          <p className="text-xs sm:text-sm text-[#AFC4E4] leading-relaxed">
            Gokul Cup 2027 Season 2 franchise owner accounts are created directly by the Tournament Host. There is no self-service signup or OTP registration.
          </p>
        </div>

        <div className="bg-[#06152F] border border-blue-500/20 rounded-2xl p-4 text-left text-xs text-[#AFC4E4] space-y-1.5">
          <p className="font-bold text-white">Already received credentials from the Host?</p>
          <p>Sign in via Franchise Owner Login using your assigned email and temporary password to set your personal password and select your franchise.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <Link href="/owner/login" className="flex-1">
            <button className="w-full py-3 px-4 bg-[#1677FF] hover:bg-blue-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg flex items-center justify-center gap-2 transition-all">
              <Shield className="w-4 h-4" />
              <span>Owner Login</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </Link>

          <Link href="/host/login" className="flex-1">
            <button className="w-full py-3 px-4 bg-[#06152F] hover:bg-[#0E2A56] text-red-300 border border-red-500/30 font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-all">
              <Gavel className="w-4 h-4 text-red-400" />
              <span>Host Login</span>
            </button>
          </Link>
        </div>

        <div className="pt-2 border-t border-blue-500/15">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#AFC4E4] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Continue as Public Guest</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
