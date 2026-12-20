import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverEffect?: boolean;
}

export function Card({ className, hoverEffect = false, children, ...props }: CardProps) {
  return (
    <div
      className={twMerge(
        clsx(
          'parchment-card rounded-2xl p-5 sm:p-6 transition-all duration-200',
          hoverEffect && 'hover:shadow-premium hover:border-royal-gold hover:-translate-y-0.5',
          className
        )
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface MetricCardProps {
  label?: string;
  title?: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode | React.ComponentType<{ className?: string }>;
  iconColor?: string;
  iconBg?: string;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  colorTheme?: 'violet' | 'blue' | 'emerald' | 'amber' | 'rose';
  className?: string;
}

export function MetricCard({
  label,
  title,
  value,
  subtitle,
  icon,
  iconColor,
  iconBg,
  trend,
  colorTheme = 'violet',
  className,
}: MetricCardProps) {
  const displayLabel = title || label || '';

  const themes = {
    violet: 'bg-royal-maroon/10 text-royal-maroon border-royal-borderGold/60',
    blue: 'bg-royal-emerald/15 text-royal-forest border-royal-emerald/35',
    emerald: 'bg-emerald-100 text-royal-forest border-emerald-400/60',
    amber: 'bg-royal-gold/20 text-royal-brown border-royal-borderGold/70',
    rose: 'bg-royal-red/15 text-royal-red border-royal-red/40',
  };

  const renderIcon = () => {
    if (!icon) return null;
    if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon)) {
      const IconComponent = icon as React.ComponentType<{ className?: string }>;
      return <IconComponent className={clsx('w-5 h-5', iconColor)} />;
    }
    return icon as React.ReactNode;
  };

  return (
    <div
      className={twMerge(
        'parchment-card rounded-2xl p-5 hover:border-royal-gold transition-all duration-200 flex flex-col justify-between',
        className
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-admin-muted">{displayLabel}</span>
        <div
          className={twMerge(
            clsx(
              'w-10 h-10 rounded-xl flex items-center justify-center border shrink-0',
              iconBg || themes[colorTheme]
            )
          )}
        >
          {renderIcon()}
        </div>
      </div>

      <div className="mt-4">
        <div className="text-2xl md:text-3xl font-black text-admin-text tracking-tight tabular-nums">
          {value}
        </div>
        {(subtitle || trend) && (
          <div className="flex items-center gap-2 mt-1">
            {trend && (
              <span
                className={clsx(
                  'text-[10px] font-extrabold px-1.5 py-0.5 rounded-md',
                  trend.isPositive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                )}
              >
                {trend.isPositive ? '↑' : '↓'} {trend.value}
              </span>
            )}
            {subtitle && <span className="text-xs text-admin-muted font-medium">{subtitle}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
