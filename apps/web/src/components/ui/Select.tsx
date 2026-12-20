import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label?: string;
  error?: string;
  hint?: string;
  options?: SelectOption[];
  children?: React.ReactNode;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, hint, options, children, ...props }, ref) => {
    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label className="block text-xs font-extrabold uppercase tracking-wide text-royal-brown">
            {label}
          </label>
        )}
        <select
          ref={ref}
          className={twMerge(
            clsx(
              'w-full px-3.5 py-2.5 bg-royal-softCream border border-royal-borderGold/80 rounded-xl text-sm font-semibold text-royal-brown focus:outline-none focus:ring-2 focus:ring-royal-gold/50 focus:border-royal-gold focus:bg-white transition-all',
              error && 'border-royal-error focus:ring-royal-error/40 focus:border-royal-error',
              className
            )
          )}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        {hint && !error && <p className="text-[11px] text-admin-muted">{hint}</p>}
        {error && <p className="text-[11px] font-semibold text-royal-error">{error}</p>}
      </div>
    );
  }
);

Select.displayName = 'Select';
