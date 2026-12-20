import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode | React.ComponentType<{ className?: string }>;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, icon, hint, ...props }, ref) => {
    const renderIcon = () => {
      if (!icon) return null;
      if (typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon)) {
        const IconComponent = icon as React.ComponentType<{ className?: string }>;
        return <IconComponent className="w-4 h-4" />;
      }
      return icon as React.ReactNode;
    };

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label className="block text-xs font-extrabold uppercase tracking-wide text-royal-brown">
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-admin-muted pointer-events-none">
              {renderIcon()}
            </div>
          )}
          <input
            ref={ref}
            className={twMerge(
              clsx(
                'w-full px-4 py-2.5 bg-royal-softCream border border-royal-borderGold/80 rounded-xl text-sm font-medium text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:ring-2 focus:ring-royal-gold/50 focus:border-royal-gold focus:bg-white transition-all shadow-inner',
                icon && 'pl-10',
                error && 'border-royal-error focus:ring-royal-error/40 focus:border-royal-error bg-red-50/60',
                className
              )
            )}
            {...props}
          />
        </div>
        {hint && !error && <p className="text-[11px] text-admin-muted">{hint}</p>}
        {error && <p className="text-[11px] font-semibold text-royal-error">{error}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';

export { Select } from './Select';
