'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn } from 'lucide-react';
import { buildPlayerImageIdentity, getImageSourceCandidates } from '@/lib/mediaUrl';
import { ImageZoomViewerModal } from './ImageZoomViewerModal';

export interface ResponsivePlayerImageProps {
  imageId?: string;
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
  imageId,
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
  const effectiveImageId = imageId || src || alt;
  const identity = buildPlayerImageIdentity(effectiveImageId, src);
  return (
    <ResponsivePlayerImageInstance
      key={identity}
      imageId={effectiveImageId}
      src={src}
      alt={alt}
      fallbackText={fallbackText}
      subtitle={subtitle}
      className={className}
      imgClassName={imgClassName}
      priority={priority}
      objectFit={objectFit}
      objectPosition={objectPosition}
      zoomable={zoomable}
      onNaturalDimensions={onNaturalDimensions}
    />
  );
}

function ResponsivePlayerImageInstance({
  imageId,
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
  const candidates = getImageSourceCandidates(src, true, imageId);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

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

  useEffect(() => {
    const el = imgRef.current;
    if (!el || !activeSrc || failed) return;
    if (el.complete) {
      if (el.naturalWidth > 0 && el.naturalHeight > 0) {
        setLoaded(true);
        onNaturalDimensions?.(el.naturalWidth, el.naturalHeight);
      } else if (candidateIndex + 1 < candidates.length) {
        setCandidateIndex((idx) => idx + 1);
        setLoaded(false);
      } else {
        setFailed(true);
      }
    }
  }, [activeSrc, candidateIndex, candidates.length, failed, onNaturalDimensions]);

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
              ref={imgRef}
              key={`${imageId}:${activeSrc}`}
              data-image-id={imageId}
              src={activeSrc}
              alt={alt}
              referrerPolicy={activeSrc.startsWith('http') ? 'no-referrer' : undefined}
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
          imageId={imageId}
          alt={alt}
          title={alt}
          subtitle={subtitle}
        />
      )}
    </>
  );
}
