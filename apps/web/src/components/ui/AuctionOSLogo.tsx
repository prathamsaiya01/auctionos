'use client';

import React from 'react';

export type AuctionOSLogoVariant = 'color' | 'mono' | 'mark';
export type AuctionOSLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface AuctionOSLogoProps {
  /**
   * 'color' -> full-color AuctionOS shield & wordmark (use on dark navy or rich broadcast headers)
   * 'mono'  -> crisp black monochrome logo (use strictly on light/white backgrounds)
   * 'mark'  -> compact square gavel emblem mark (use for collapsed sidebars / compact badges)
   */
  variant?: AuctionOSLogoVariant;
  size?: AuctionOSLogoSize;
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<AuctionOSLogoVariant, Record<AuctionOSLogoSize, string>> = {
  color: {
    xs: 'h-7 w-auto',
    sm: 'h-9 w-auto',
    md: 'h-11 sm:h-12 w-auto',
    lg: 'h-14 sm:h-16 w-auto',
    xl: 'h-16 sm:h-20 w-auto'
  },
  mono: {
    xs: 'h-7 w-auto',
    sm: 'h-9 w-auto',
    md: 'h-11 w-auto',
    lg: 'h-14 w-auto',
    xl: 'h-16 w-auto'
  },
  mark: {
    xs: 'h-7 w-7',
    sm: 'h-9 w-9',
    md: 'h-11 w-11',
    lg: 'h-14 w-14',
    xl: 'h-16 w-16'
  }
};

const SRC_MAP: Record<AuctionOSLogoVariant, string> = {
  color: '/images/brand/auctionos-logo-color.png',
  mono: '/images/brand/auctionos-logo-mono.png',
  mark: '/images/auctionos-sold-emblem.png'
};

export function AuctionOSLogo({
  variant = 'color',
  size = 'md',
  className = '',
  alt = 'AuctionOS'
}: AuctionOSLogoProps) {
  return (
    <img
      src={SRC_MAP[variant]}
      alt={alt}
      className={`object-contain shrink-0 select-none ${SIZE_CLASSES[variant][size]} ${className}`}
      draggable={false}
    />
  );
}
