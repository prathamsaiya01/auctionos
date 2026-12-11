'use client';

import React from 'react';

interface GokulCupBannerProps {
  size?: 'compact' | 'default' | 'hero';
  className?: string;
}

/**
 * Championship-grade GOKUL CUP — SEASON 2 royal maroon & metallic gold title banner.
 * Preserves deep maroon (#781B20) / dark burgundy (#410B12) palette, antique & champagne
 * gold metallic typography (#D4AF37 / #F8E6AE), subtle luxury weave texture, golden
 * title aura, ornamental divider, and thin gold border with corner detailing.
 */
export function GokulCupBanner({
  size = 'default',
  className = ''
}: GokulCupBannerProps) {
  const isCompact = size === 'compact';
  const isHero = size === 'hero';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl select-none ${
        isCompact
          ? 'px-6 py-2.5 sm:px-9 sm:py-3'
          : isHero
            ? 'px-10 py-6 sm:px-16 sm:py-8'
            : 'px-7 py-3 sm:px-11 sm:py-3.5'
      } ${className}`}
      style={{
        background:
          'linear-gradient(135deg, #410B12 0%, #781B20 38%, #781B20 62%, #410B12 100%)',
        boxShadow:
          '0 14px 36px -8px rgba(20, 3, 6, 0.8), inset 0 1px 0 rgba(248, 230, 174, 0.25)'
      }}
    >
      {/* Subtle Luxury Diamond Weave Texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            'repeating-linear-gradient(45deg, rgba(248,230,174,0.04) 0px, rgba(248,230,174,0.04) 1px, transparent 1px, transparent 14px), repeating-linear-gradient(-45deg, rgba(212,175,55,0.04) 0px, rgba(212,175,55,0.04) 1px, transparent 1px, transparent 14px)'
        }}
      />

      {/* Subtle Golden Glow Behind Title */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(248, 230, 174, 0.22) 0%, rgba(212, 175, 55, 0.09) 46%, rgba(65, 11, 18, 0) 76%)'
        }}
      />

      {/* Thin Antique Gold Outer Border + Inner Champagne Hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-1 rounded-xl border border-[#D4AF37]/85"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[7px] rounded-[10px] border border-[#F8E6AE]/25"
      />

      {/* Elegant Corner Detailing */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-1.5 left-1.5 w-5 h-5 text-[#F8E6AE]"
        viewBox="0 0 24 24"
        fill="none"
      >
        <path d="M2 16V5C2 3.34 3.34 2 5 2H16" stroke="#D4AF37" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="6,4 8,6 6,8 4,6" fill="#F8E6AE" />
      </svg>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-1.5 right-1.5 w-5 h-5 text-[#F8E6AE] rotate-90"
        viewBox="0 0 24 24"
        fill="none"
      >
        <path d="M2 16V5C2 3.34 3.34 2 5 2H16" stroke="#D4AF37" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="6,4 8,6 6,8 4,6" fill="#F8E6AE" />
      </svg>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1.5 left-1.5 w-5 h-5 text-[#F8E6AE] -rotate-90"
        viewBox="0 0 24 24"
        fill="none"
      >
        <path d="M2 16V5C2 3.34 3.34 2 5 2H16" stroke="#D4AF37" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="6,4 8,6 6,8 4,6" fill="#F8E6AE" />
      </svg>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1.5 right-1.5 w-5 h-5 text-[#F8E6AE] rotate-180"
        viewBox="0 0 24 24"
        fill="none"
      >
        <path d="M2 16V5C2 3.34 3.34 2 5 2H16" stroke="#D4AF37" strokeWidth="1.8" strokeLinecap="round" />
        <polygon points="6,4 8,6 6,8 4,6" fill="#F8E6AE" />
      </svg>

      {/* Centered Championship Typography */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center">
        <h1
          className={`font-serif-royal font-black uppercase leading-none whitespace-nowrap text-transparent bg-clip-text ${
            isCompact
              ? 'text-2xl sm:text-3xl tracking-[0.14em]'
              : isHero
                ? 'text-4xl sm:text-6xl tracking-[0.16em]'
                : 'text-3xl sm:text-4xl md:text-[2.6rem] tracking-[0.15em]'
          }`}
          style={{
            backgroundImage:
              'linear-gradient(180deg, #FFF7DA 0%, #F8E6AE 32%, #D4AF37 64%, #A57C18 86%, #F8E6AE 100%)',
            filter:
              'drop-shadow(0 3px 6px rgba(24, 3, 6, 0.9)) drop-shadow(0 0 14px rgba(212, 175, 55, 0.28))'
          }}
        >
          GOKUL CUP
        </h1>

        {/* Sophisticated Gold Ornamental Divider */}
        <div
          aria-hidden="true"
          className={`flex items-center justify-center gap-2 w-full ${
            isCompact ? 'my-1.5 max-w-[200px]' : isHero ? 'my-3 max-w-[360px]' : 'my-1.5 max-w-[240px]'
          }`}
        >
          <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-[#D4AF37]/80 to-[#F8E6AE]" />
          <span className="w-1 h-1 rounded-full bg-[#D4AF37]" />
          <span className="w-2 h-2 rotate-45 bg-gradient-to-br from-[#F8E6AE] to-[#D4AF37] border border-[#410B12] shadow-[0_0_8px_rgba(248,230,174,0.65)] shrink-0" />
          <span className="w-1 h-1 rounded-full bg-[#D4AF37]" />
          <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-[#D4AF37]/80 to-[#F8E6AE]" />
        </div>

        {/* SEASON 2 — Centered Directly Underneath in Subtle Metallic Gold */}
        <span
          className={`font-serif-royal font-bold uppercase leading-none whitespace-nowrap text-transparent bg-clip-text ${
            isCompact
              ? 'text-[11px] sm:text-xs tracking-[0.34em]'
              : isHero
                ? 'text-base sm:text-xl tracking-[0.42em]'
                : 'text-xs sm:text-sm tracking-[0.38em]'
          }`}
          style={{
            backgroundImage:
              'linear-gradient(90deg, #D4AF37 0%, #F8E6AE 35%, #FFF6D6 50%, #F8E6AE 65%, #D4AF37 100%)',
            filter: 'drop-shadow(0 2px 4px rgba(24, 3, 6, 0.85))'
          }}
        >
          SEASON 2
        </span>
      </div>
    </div>
  );
}
