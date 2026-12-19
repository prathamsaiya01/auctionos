'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';
  showCloseButton?: boolean;
  theme?: 'light' | 'dark';
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'md',
  showCloseButton = true,
  theme = 'light',
}: ModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidths = {
    sm: 'max-w-[calc(100vw-1.25rem)] sm:max-w-sm',
    md: 'max-w-[calc(100vw-1.25rem)] sm:max-w-md',
    lg: 'max-w-[calc(100vw-1.25rem)] sm:max-w-lg',
    xl: 'max-w-[calc(100vw-1.25rem)] sm:max-w-xl',
    '2xl': 'max-w-[calc(100vw-1.25rem)] sm:max-w-2xl',
    '4xl': 'max-w-[calc(100vw-1.25rem)] sm:max-w-4xl',
  };

  const isDark = theme === 'dark';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      {/* Click outside backdrop */}
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      {/* Modal Dialog Body */}
      <div
        role="dialog"
        aria-modal="true"
        className={twMerge(
          clsx(
            'relative rounded-2xl sm:rounded-3xl shadow-2xl w-full p-4 sm:p-6 md:p-8 z-10 animate-scale-up overflow-hidden max-h-[92vh] flex flex-col',
            isDark
              ? 'bg-gradient-to-b from-royal-maroon to-royal-burgundy text-royal-softCream border-2 border-royal-gold/85 shadow-[0_18px_50px_rgba(20,3,5,0.85)]'
              : 'parchment-surface shadow-2xl border-2 border-royal-gold/85 text-royal-brown',
            maxWidths[maxWidth]
          )
        )}
      >
        {/* Header */}
        {(title || showCloseButton) && (
          <div
            className={twMerge(
              clsx(
                'flex items-start justify-between pb-4 mb-4 shrink-0',
                isDark ? 'border-b border-royal-gold/35' : 'border-b border-royal-borderGold/50'
              )
            )}
          >
            <div>
              {title && (
                <h3
                  className={twMerge(
                    clsx(
                      'text-lg md:text-xl font-black tracking-tight',
                      isDark ? 'text-royal-cream' : 'text-royal-brown'
                    )
                  )}
                >
                  {title}
                </h3>
              )}
              {subtitle && (
                <p
                  className={twMerge(
                    clsx('text-xs mt-1 leading-relaxed', isDark ? 'text-royal-parchment/85' : 'text-admin-muted')
                  )}
                >
                  {subtitle}
                </p>
              )}
            </div>
            {showCloseButton && (
              <button
                onClick={onClose}
                className={twMerge(
                  clsx(
                    'min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-xl transition-colors shrink-0',
                    isDark
                      ? 'text-royal-parchment hover:text-white hover:bg-royal-burgundy/80 border border-transparent hover:border-royal-gold/50'
                      : 'text-admin-muted hover:text-royal-red hover:bg-royal-cream'
                  )
                )}
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Content */}
        <div className="overflow-y-auto overflow-x-hidden flex-1 pr-1">{children}</div>
      </div>
    </div>
  );
}
