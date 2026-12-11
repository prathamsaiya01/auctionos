'use client';

import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { Smartphone, Copy, Check, Wifi, ExternalLink, RefreshCw } from 'lucide-react';

interface NetworkAddress {
  name: string;
  address: string;
  url: string;
}

interface MobileRemoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  auctionId?: string;
  tournamentId?: string;
}

export function MobileRemoteModal({
  isOpen,
  onClose,
  auctionId,
  tournamentId
}: MobileRemoteModalProps) {
  const pathname = usePathname() || '/dashboard';
  const [selectedBaseUrl, setSelectedBaseUrl] = useState<string>('');
  const [selectedRoute, setSelectedRoute] = useState<string>(pathname);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const { data: netInfo, isFetching, refetch } = useQuery({
    queryKey: ['network-info'],
    queryFn: async () => {
      const res: any = await api.get('/public/network-info');
      return res.data as {
        webPort: number;
        apiPort: number;
        primaryUrl: string;
        addresses: NetworkAddress[];
      };
    },
    enabled: isOpen
  });

  useEffect(() => {
    if (isOpen) {
      setSelectedRoute(pathname || '/dashboard');
    }
  }, [isOpen, pathname]);

  const baseCandidates = useMemo(() => {
    const list: Array<{ label: string; url: string }> = [];
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1') {
        list.push({
          label: `Current Origin (${window.location.host})`,
          url: window.location.origin
        });
      }
    }
    if (netInfo?.addresses) {
      for (const addr of netInfo.addresses) {
        if (!list.some((item) => item.url === addr.url)) {
          list.push({
            label: `${addr.name} (${addr.address})`,
            url: addr.url
          });
        }
      }
    }
    if (list.length === 0 && netInfo?.primaryUrl) {
      list.push({ label: 'Primary Network URL', url: netInfo.primaryUrl });
    }
    if (list.length === 0 && typeof window !== 'undefined') {
      list.push({ label: 'Current Browser URL', url: window.location.origin });
    }
    return list;
  }, [netInfo]);

  useEffect(() => {
    if (baseCandidates.length > 0 && (!selectedBaseUrl || !baseCandidates.some((c) => c.url === selectedBaseUrl))) {
      setSelectedBaseUrl(baseCandidates[0].url);
    }
  }, [baseCandidates, selectedBaseUrl]);

  const routeOptions = useMemo(() => {
    const opts: Array<{ label: string; path: string }> = [
      { label: 'This Current Screen', path: pathname || '/dashboard' }
    ];
    if (auctionId) {
      const livePath = `/auctions/${auctionId}/auctioneer`;
      if (!opts.some((o) => o.path === livePath)) {
        opts.push({ label: 'Live Auctioneer Console', path: livePath });
      }
    }
    if (tournamentId) {
      const tourPath = `/tournaments/${tournamentId}`;
      if (!opts.some((o) => o.path === tourPath)) {
        opts.push({ label: 'Tournament Hub', path: tourPath });
      }
    }
    if (!opts.some((o) => o.path === '/auctioneer')) {
      opts.push({ label: 'Auctioneer Hub', path: '/auctioneer' });
    }
    if (!opts.some((o) => o.path === '/dashboard')) {
      opts.push({ label: 'Host Operations Dashboard', path: '/dashboard' });
    }
    return opts;
  }, [pathname, auctionId, tournamentId]);

  const fullTargetUrl = useMemo(() => {
    const base = (selectedBaseUrl || 'http://localhost:3000').replace(/\/+$/, '');
    const route = selectedRoute.startsWith('/') ? selectedRoute : `/${selectedRoute}`;
    return `${base}${route}`;
  }, [selectedBaseUrl, selectedRoute]);

  useEffect(() => {
    if (!isOpen || !fullTargetUrl) return;
    let cancelled = false;
    QRCode.toDataURL(fullTargetUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#3B090D',
        light: '#FFFDF7'
      }
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, fullTargetUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullTargetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="md"
      theme="dark"
      title={
        <div className="flex items-center gap-2.5 text-[#FFF7E6]">
          <div className="w-8 h-8 rounded-xl bg-[#075C4C] border border-[#F0C56C]/60 flex items-center justify-center text-[#F0C56C]">
            <Smartphone className="w-4 h-4" />
          </div>
          <span className="text-lg font-black tracking-tight font-display uppercase">
            Control From Phone
          </span>
        </div>
      }
      subtitle="Scan with your phone camera on the same Wi-Fi to run the entire auction and tournament from mobile"
    >
      <div className="space-y-4">
        {/* QR Code Display */}
        <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FFFDF7] border-2 border-[#B77B28] shadow-inner">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Scan to open Host Control on Phone"
              className="w-48 h-48 rounded-xl border border-[#B77B28]/40"
            />
          ) : (
            <div className="w-48 h-48 rounded-xl bg-[#FFF7E6] flex items-center justify-center text-xs font-bold text-[#6E3B1F]">
              Generating QR...
            </div>
          )}
          <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-black text-[#075C4C] uppercase tracking-wider">
            <Wifi className="w-3.5 h-3.5" />
            <span>Same Wi-Fi / LAN Instant Sync</span>
          </div>
        </div>

        {/* Network Interface & Target Screen Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-[#E8C58E] uppercase">
                Network Address
              </label>
              <button
                type="button"
                onClick={() => refetch()}
                className="text-[10px] text-[#F0C56C] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
            <select
              value={selectedBaseUrl}
              onChange={(e) => setSelectedBaseUrl(e.target.value)}
              className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
            >
              {baseCandidates.map((c) => (
                <option key={c.url} value={c.url}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#E8C58E] uppercase mb-1">
              Target Host Page
            </label>
            <select
              value={selectedRoute}
              onChange={(e) => setSelectedRoute(e.target.value)}
              className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
            >
              {routeOptions.map((opt) => (
                <option key={opt.path} value={opt.path}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Direct URL + Copy */}
        <div className="p-3 rounded-xl bg-[#2A0609] border border-[#B77B28]/45 flex items-center justify-between gap-2">
          <code className="text-xs text-[#F0C56C] font-mono break-all select-all">
            {fullTargetUrl}
          </code>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-[#075C4C] hover:bg-[#096E5B] text-[#FFF7E6] text-xs font-black inline-flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <a
              href={fullTargetUrl}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/40 text-[#F0C56C]"
              title="Open link"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-[#560D12]/80 border border-[#B77B28]/35 text-[11px] text-[#E8C58E] space-y-1 leading-relaxed">
          <p className="font-bold text-[#FFF7E6]">Quick Phone Setup:</p>
          <p>1. Make sure your phone and host computer are on the same Wi-Fi network.</p>
          <p>2. Scan the QR code above and sign in with your Host / Auctioneer account (you will return straight to this control screen).</p>
          <p>3. Use the bottom thumb dock on mobile to Raise Bid, Sold, Unsold, Pause, Next Player, Undo, or manage Players, Teams, and Settings.</p>
        </div>
      </div>
    </Modal>
  );
}
