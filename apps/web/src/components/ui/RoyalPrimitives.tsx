'use client';

import React from 'react';
import Link from 'next/link';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Button } from './Button';
import { Card } from './Card';
import { Badge } from './Badge';
import { Input } from './Input';
import { Select } from './Select';
import { Modal } from './Modal';
import { EmptyState } from './EmptyState';
import { CardLoadingSkeleton, Skeleton } from './LoadingSkeleton';

export {
  Button as AuctionOSButton,
  Card as AuctionOSCard,
  Badge as AuctionOSBadge,
  Input as AuctionOSInput,
  Select as AuctionOSSelect,
  Modal as AuctionOSModal,
  EmptyState as AuctionOSEmptyState,
  CardLoadingSkeleton as AuctionOSLoadingState,
};

/**
 * Lightweight Royal Maroon & Gold decorative backdrop with stadium floodlights
 * and corner flourishes kept strictly along outer viewport edges so content stays crisp.
 */
export function RoyalStageBackdrop({
  showStadiumSilhouette = true,
  className = '',
}: {
  showStadiumSilhouette?: boolean;
  className?: string;
}) {
  return (
    <div className={twMerge('pointer-events-none fixed inset-0 overflow-hidden z-0', className)} aria-hidden="true">
      <div className="absolute inset-0 royal-stage-bg" />
      <div className="absolute -top-24 -left-16 w-[45vw] h-[42vh] floodlight-left opacity-80" />
      <div className="absolute -top-24 -right-16 w-[45vw] h-[42vh] floodlight-right opacity-80" />

      {/* Subtle gold inner stage frame */}
      <div className="hidden sm:block absolute inset-3 rounded-[26px] border border-royal-gold/25" />

      {/* Gold corner ornaments */}
      <svg className="hidden sm:block absolute top-3 left-3 w-12 h-12 text-royal-antique/55" viewBox="0 0 48 48" fill="none">
        <path d="M4 32V12C4 7.6 7.6 4 12 4H32" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      </svg>
      <svg className="hidden sm:block absolute top-3 right-3 w-12 h-12 text-royal-antique/55 rotate-90" viewBox="0 0 48 48" fill="none">
        <path d="M4 32V12C4 7.6 7.6 4 12 4H32" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      </svg>

      {showStadiumSilhouette && (
        <svg
          className="absolute bottom-0 inset-x-0 w-full h-24 sm:h-32 text-royal-burgundy/75 opacity-80"
          preserveAspectRatio="none"
          viewBox="0 0 1440 160"
          fill="none"
        >
          <path
            d="M0 160V116C120 82 260 95 400 108C560 124 640 82 720 82C800 82 880 124 1040 108C1180 95 1320 82 1440 116V160H0Z"
            fill="currentColor"
          />
          <path
            d="M0 120C220 96 460 126 720 92C980 126 1220 96 1440 120"
            stroke="#D99A27"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />
        </svg>
      )}
    </div>
  );
}

/**
 * Ornamental Gold Horizontal Divider
 */
export function RoyalDivider({ className = '' }: { className?: string }) {
  return (
    <div className={twMerge('flex items-center gap-3 my-2', className)} aria-hidden="true">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-royal-borderGold/70 to-royal-gold/80" />
      <span className="w-2 h-2 rotate-45 bg-royal-gold border border-royal-cream/60 shrink-0" />
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-royal-borderGold/70 to-royal-gold/80" />
    </div>
  );
}

/**
 * Reusable Parchment Content Panel
 */
export function AuctionOSPanel({
  children,
  className = '',
  emeraldHeader,
  padded = true,
}: {
  children: React.ReactNode;
  className?: string;
  emeraldHeader?: React.ReactNode;
  padded?: boolean;
}) {
  return (
    <div
      className={twMerge(
        'parchment-surface rounded-2xl sm:rounded-3xl relative overflow-hidden',
        padded && 'p-4 sm:p-6',
        className
      )}
    >
      {emeraldHeader && (
        <div className="royal-emerald-banner rounded-xl px-4 py-2.5 mb-4 flex items-center justify-between gap-2">
          {emeraldHeader}
        </div>
      )}
      {children}
    </div>
  );
}

/**
 * Unified Section Header on Maroon or Parchment surfaces
 */
export function AuctionOSSectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
  surface = 'parchment',
  className = '',
}: {
  eyebrow?: string;
  title: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
  surface?: 'parchment' | 'maroon';
  className?: string;
}) {
  const isMaroon = surface === 'maroon';
  return (
    <div className={twMerge('flex flex-col sm:flex-row sm:items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <p
            className={clsx(
              'text-[10px] font-black uppercase tracking-[0.18em] mb-1',
              isMaroon ? 'text-royal-antique' : 'text-royal-red'
            )}
          >
            {eyebrow}
          </p>
        )}
        <h2
          className={clsx(
            'text-lg sm:text-xl font-black tracking-tight',
            isMaroon ? 'text-royal-softCream' : 'text-royal-brown'
          )}
        >
          {title}
        </h2>
        {subtitle && (
          <p className={clsx('text-xs mt-0.5', isMaroon ? 'text-royal-parchment/85' : 'text-admin-muted')}>
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/**
 * Reusable Royal Page Header
 */
export function AuctionOSPageHeader({
  title,
  subtitle,
  breadcrumbs,
  actions,
  className = '',
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={twMerge(
        'parchment-surface rounded-2xl sm:rounded-3xl p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4',
        className
      )}
    >
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-admin-muted mb-1">
            {breadcrumbs.map((b, i) => (
              <React.Fragment key={i}>
                {b.href ? (
                  <Link href={b.href} className="hover:text-royal-red transition-colors">
                    {b.label}
                  </Link>
                ) : (
                  <span className="text-royal-brown font-extrabold">{b.label}</span>
                )}
                {i < breadcrumbs.length - 1 && <span>/</span>}
              </React.Fragment>
            ))}
          </div>
        )}
        <h1 className="text-xl sm:text-2xl font-black text-royal-brown tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs sm:text-sm text-admin-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/**
 * Unified Tab Pill Strip
 */
export function AuctionOSTab<T extends string>({
  tabs,
  activeTab,
  onChange,
  className = '',
}: {
  tabs: Array<{ id: T; label: string; icon?: React.ReactNode; badge?: string | number }>;
  activeTab: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div
      className={twMerge(
        'flex items-center gap-1.5 p-1.5 rounded-2xl bg-royal-cream/85 border border-royal-borderGold/60 overflow-x-auto',
        className
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={clsx(
              'inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide whitespace-nowrap transition-all shrink-0',
              active
                ? 'bg-gradient-to-b from-royal-red to-royal-maroon text-royal-softCream shadow-sm border border-royal-gold/70'
                : 'text-royal-brown/80 hover:text-royal-maroon hover:bg-white/60'
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={clsx(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums',
                  active ? 'bg-royal-antique text-royal-brown' : 'bg-royal-parchment text-royal-brown'
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Live / Connection Status Pill
 */
export function AuctionOSStatusIndicator({
  status,
  label,
}: {
  status: 'LIVE' | 'PAUSED' | 'UPCOMING' | 'COMPLETED' | 'CONNECTED' | 'SYNCING';
  label?: string;
}) {
  const styles: Record<typeof status, string> = {
    LIVE: 'bg-royal-red text-royal-softCream border-royal-gold',
    PAUSED: 'bg-amber-600 text-white border-royal-antique',
    UPCOMING: 'bg-royal-emerald text-royal-softCream border-royal-borderGold',
    COMPLETED: 'bg-royal-brown text-royal-cream border-royal-borderGold',
    CONNECTED: 'bg-emerald-100 text-royal-forest border-emerald-400',
    SYNCING: 'bg-amber-100 text-royal-brown border-amber-400',
  };
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border whitespace-nowrap',
        styles[status]
      )}
    >
      <span
        className={clsx(
          'w-2 h-2 rounded-full shrink-0',
          status === 'LIVE' || status === 'CONNECTED'
            ? 'bg-emerald-300 animate-pulse'
            : status === 'PAUSED' || status === 'SYNCING'
            ? 'bg-amber-300'
            : 'bg-royal-antique'
        )}
      />
      <span>{label || status}</span>
    </span>
  );
}

/**
 * Parchment Data Table Wrapper
 */
export function AuctionOSTable({
  headers,
  children,
  className = '',
}: {
  headers: React.ReactNode[];
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={twMerge('w-full overflow-x-auto rounded-2xl border border-royal-borderGold/60 bg-royal-softCream', className)}>
      <table className="w-full text-left border-collapse text-xs sm:text-sm">
        <thead className="bg-gradient-to-b from-royal-maroon to-royal-burgundy text-royal-cream border-b border-royal-gold/60">
          <tr>
            {headers.map((h, i) => (
              <th key={i} className="px-4 py-3 text-[11px] font-black uppercase tracking-wider whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-royal-borderGold/30 text-royal-brown">{children}</tbody>
      </table>
    </div>
  );
}

export { Skeleton };
