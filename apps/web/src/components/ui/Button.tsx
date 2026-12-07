'use client';

import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'dark' | 'auction-bid' | 'gold' | 'emerald';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isLoading?: boolean;
  loading?: boolean;
  icon?: React.ReactNode | React.ComponentType<{ className?: string }>;
  iconPosition?: 'left' | 'right';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      loading = false,
      disabled,
      icon,
      iconPosition = 'left',
      children,
      ...props
    },
    ref
  ) => {
    const isBusy = isLoading || loading;

    const baseStyles =
      'inline-flex items-center justify-center font-bold tracking-tight rounded-xl transition-all select-none disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] focus:outline-none focus:ring-2 focus:ring-royal-gold/70 focus:ring-offset-1';

    const variants = {
      primary:
        'bg-gradient-to-b from-royal-red via-[#9F171B] to-royal-maroon hover:from-[#C72327] hover:to-[#781115] text-royal-softCream border border-royal-gold shadow-md shadow-royal-burgundy/35',
      secondary:
        'bg-gradient-to-b from-royal-emerald to-royal-forest hover:from-[#09735F] hover:to-[#064A3E] text-royal-softCream border border-royal-gold/80 shadow-md shadow-royal-forest/30',
      outline:
        'bg-royal-softCream hover:bg-royal-cream text-royal-brown border border-royal-borderGold/80 hover:border-royal-gold shadow-xs',
      ghost:
        'bg-transparent hover:bg-royal-cream/70 text-royal-brown hover:text-royal-maroon',
      danger:
        'bg-gradient-to-b from-[#C72327] to-[#8C1317] hover:from-[#D5292E] hover:to-[#9F171B] text-royal-softCream border border-royal-antique/60 shadow-md shadow-royal-maroon/30',
      success:
        'bg-gradient-to-b from-royal-success to-royal-forest hover:from-[#298A59] hover:to-[#075C4C] text-royal-softCream border border-royal-gold/75 shadow-md',
      dark:
        'bg-gradient-to-b from-royal-maroon to-royal-burgundy hover:from-[#7A1317] hover:to-[#4A0A0E] text-royal-cream border border-royal-gold/80 shadow-md shadow-black/30',
      'auction-bid':
        'bg-gradient-to-r from-royal-emerald via-[#096E5B] to-royal-forest hover:from-[#0A7D68] hover:to-royal-emerald text-royal-cream border-2 border-royal-antique shadow-glow-gold font-black',
      gold:
        'bg-gradient-to-b from-[#F4D79D] via-[#D99A27] to-[#B77B28] hover:from-[#F9E3B5] hover:to-[#C88929] text-[#3B090D] border border-[#8C5B12] shadow-md font-black',
      emerald:
        'bg-gradient-to-b from-[#08735F] via-[#075C4C] to-[#054539] hover:from-[#09846E] hover:to-[#075C4C] text-[#FFFDF7] border border-[#F0C56C]/75 shadow-md',
    };

    const sizes = {
      xs: 'text-[11px] px-2.5 py-1.5 gap-1.5 rounded-lg',
      sm: 'text-xs px-3 py-2 gap-1.5',
      md: 'text-sm px-4 py-2.5 gap-2',
      lg: 'text-base px-6 py-3.5 gap-2.5 rounded-2xl',
      xl: 'text-lg px-8 py-4 gap-3 rounded-2xl',
    };

    const renderIcon = () => {
      if (!icon) return null;
      if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon)) {
        const IconComponent = icon as React.ComponentType<{ className?: string }>;
        return <IconComponent className="w-4 h-4 shrink-0" />;
      }
      return <span className="shrink-0">{icon as React.ReactNode}</span>;
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isBusy}
        className={twMerge(clsx(baseStyles, variants[variant], sizes[size], className))}
        {...props}
      >
        {isBusy ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          icon && iconPosition === 'left' && renderIcon()
        )}
        <span>{children}</span>
        {!isBusy && icon && iconPosition === 'right' && renderIcon()}
      </button>
    );
  }
);

Button.displayName = 'Button';
