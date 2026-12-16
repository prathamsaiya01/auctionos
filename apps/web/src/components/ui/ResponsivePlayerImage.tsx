'use client';

import React, { useEffect, useState } from 'react';
import { ZoomIn } from 'lucide-react';
import { getImageSourceCandidates } from '@/lib/mediaUrl';
import { ImageZoomViewerModal } from './ImageZoomViewerModal';

export interface ResponsivePlayerImageProps {
  src?: string | null;
  alt: string;
  fallbackText?: string;
  subtitle?: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  objectFit?: 'cover' | 'contain';
  objectPosition?: 'top' | 'center';
  zoomable?: boolean;
  onNaturalDimensions?: (width: number, height: number) => void;
}

export function ResponsivePlayerImage({
  src,
  alt,
  fallbackText,
  subtitle,
  className = '',
  imgClassName = '',
  priority = false,
  objectFit = 'cover',
  objectPosition = 'top',
  zoomable = false,
  onNaturalDimensions
}: ResponsivePlayerImageProps) {
  const candidates = getImageSourceCandidates(src, true);
  const candidatesKey = candidates.join('|');
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    setCandidateIndex(0);
    setLoaded(false);
    setFailed(false);
  }, [candidatesKey]);

  const activeSrc = candidates[candidateIndex] || null;
  const initials =
    (fallbackText || alt || 'PL')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join('')
      .toUpperCase() || 'PL';

  const handleError = () => {
    if (candidateIndex + 1 < candidates.length) {
      setCandidateIndex((idx) => idx + 1);
      setLoaded(false);
    } else {
      setFailed(true);
    }
  };

  const fitClass = objectFit === 'contain' ? 'object-contain' : 'object-cover';
  const posClass = objectPosition === 'center' ? 'object-center' : 'object-top';
  const canOpenZoom = Boolean(zoomable && activeSrc && !failed);

  return (
    <>
      <div
        className={`relative overflow-hidden bg-[#3B090D] flex items-center justify-center ${
          canOpenZoom ? 'group cursor-zoom-in' : ''
        } ${className}`}
        onClick={(e) => {
          if (!canOpenZoom) return;
          e.stopPropagation();
          setZoomOpen(true);
        }}
        role={canOpenZoom ? 'button' : undefined}
        tabIndex={canOpenZoom ? 0 : undefined}
        aria-label={canOpenZoom ? `View full-size photograph of ${alt}` : undefined}
        onKeyDown={(e) => {
          if (canOpenZoom && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            e.stopPropagation();
            setZoomOpen(true);
          }
        }}
      >
        {activeSrc && !failed ? (
          <>
            {!loaded && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-[#4D0B10] via-[#650F13] to-[#3B090D] animate-pulse"
              />
            )}
            <img
              src={activeSrc}
              alt={alt}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              onLoad={(e) => {
                setLoaded(true);
                if (onNaturalDimensions) {
                  const target = e.currentTarget;
                  onNaturalDimensions(target.naturalWidth, target.naturalHeight);
                }
              }}
              onError={handleError}
              className={`w-full h-full ${fitClass} ${posClass} transition-opacity duration-200 ${
                loaded ? 'opacity-100' : 'opacity-0'
              } ${imgClassName}`}
            />
            {canOpenZoom && loaded && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1 right-1 p-1 rounded-md bg-black/55 text-[#F0C56C] opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <ZoomIn className="w-3 h-3" />
              </span>
            )}
          </>
        ) : (
          <span className="font-display font-black text-[#F0C56C] select-none">
            {initials}
          </span>
        )}
      </div>

      {zoomOpen && (
        <ImageZoomViewerModal
          isOpen={zoomOpen}
          onClose={() => setZoomOpen(false)}
          src={src}
          alt={alt}
          title={alt}
          subtitle={subtitle}
        />
      )}
    </>
  );
}
