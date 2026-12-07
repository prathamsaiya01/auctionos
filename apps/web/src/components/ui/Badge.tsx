import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'neutral' | 'live' | 'category' | 'purple' | 'info';
  size?: 'xs' | 'sm' | 'md';
  dot?: boolean;
}

export function Badge({
  className,
  variant = 'neutral',
  size = 'sm',
  dot = false,
  children,
  ...props
}: BadgeProps) {
  const baseStyles = 'inline-flex items-center font-bold tracking-tight rounded-full select-none';

  const variants = {
    primary: 'bg-royal-maroon text-royal-cream border border-royal-gold/70',
    secondary: 'bg-royal-emerald text-royal-softCream border border-royal-gold/60',
    success: 'bg-emerald-100 text-royal-forest border border-emerald-500/50',
    warning: 'bg-royal-parchment text-royal-brown border border-royal-borderGold',
    danger: 'bg-red-100 text-royal-error border border-royal-red/40',
    neutral: 'bg-royal-cream text-royal-brown border border-royal-borderGold/50',
    live: 'bg-royal-red text-royal-softCream border border-royal-antique font-black shadow-sm',
    category: 'bg-royal-antique/35 text-royal-brown border border-royal-borderGold font-extrabold uppercase',
    purple: 'bg-royal-maroon/10 text-royal-maroon border border-royal-borderGold/70 font-extrabold',
    info: 'bg-royal-emerald/15 text-royal-forest border border-royal-emerald/35 font-semibold',
  };

  const dotColors = {
    primary: 'bg-royal-antique',
    secondary: 'bg-emerald-300',
    success: 'bg-royal-success',
    warning: 'bg-royal-warning',
    danger: 'bg-royal-error',
    neutral: 'bg-royal-borderGold',
    live: 'bg-emerald-300 animate-pulse',
    category: 'bg-royal-gold',
    purple: 'bg-royal-maroon',
    info: 'bg-royal-emerald',
  };

  const sizes = {
    xs: 'text-[10px] px-2 py-0.5 gap-1',
    sm: 'text-xs px-2.5 py-1 gap-1.5',
    md: 'text-sm px-3.5 py-1.5 gap-2',
  };

  return (
    <span className={twMerge(clsx(baseStyles, variants[variant], sizes[size], className))} {...props}>
      {dot && (
        <span className={clsx('w-1.5 h-1.5 rounded-full shrink-0', dotColors[variant])} />
      )}
      {children}
    </span>
  );
}
