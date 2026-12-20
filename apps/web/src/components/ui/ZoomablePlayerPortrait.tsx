'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { buildPlayerImageIdentity, getImageSourceCandidates } from '@/lib/mediaUrl';
import {
  clampPanOffset,
  clampZoomScale,
  computePinchZoom,
  computeStepZoom,
  getNextDoubleClickZoom,
  WHEEL_ZOOM_STEP,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  type PanOffset
} from '@/lib/imageZoom';
import { ImageZoomViewerModal } from './ImageZoomViewerModal';

export interface ZoomablePlayerPortraitProps {
  imageId?: string;
  src?: string | null;
  alt: string;
  fallbackText?: string;
  subtitle?: string;
  className?: string;
  priority?: boolean;
  showControls?: boolean;
  allowFullscreenModal?: boolean;
  objectFit?: 'contain' | 'cover';
  objectPosition?: 'top' | 'center';
  topOverlay?: React.ReactNode;
  onNaturalDimensions?: (width: number, height: number) => void;
}

export function ZoomablePlayerPortrait({
  imageId,
  src,
  alt,
  fallbackText,
  subtitle,
  className = '',
  priority = true,
  showControls = true,
  allowFullscreenModal = true,
  objectFit = 'contain',
  objectPosition = 'center',
  topOverlay,
  onNaturalDimensions
}: ZoomablePlayerPortraitProps) {
  const effectiveImageId = imageId || src || alt;
  const identity = buildPlayerImageIdentity(effectiveImageId, src);

  return (
    <ZoomablePlayerPortraitInstance
      key={identity}
      identity={identity}
      imageId={effectiveImageId}
      src={src}
      alt={alt}
      fallbackText={fallbackText}
      subtitle={subtitle}
      className={className}
      priority={priority}
      showControls={showControls}
      allowFullscreenModal={allowFullscreenModal}
      objectFit={objectFit}
      objectPosition={objectPosition}
      topOverlay={topOverlay}
      onNaturalDimensions={onNaturalDimensions}
    />
  );
}

interface InstanceProps extends ZoomablePlayerPortraitProps {
  identity: string;
  imageId: string;
}

function ZoomablePlayerPortraitInstance({
  identity,
  imageId,
  src,
  alt,
  fallbackText,
  subtitle,
  className = '',
  priority = true,
  showControls = true,
  allowFullscreenModal = true,
  objectFit = 'contain',
  objectPosition = 'center',
  topOverlay,
  onNaturalDimensions
}: InstanceProps) {
  const candidates = getImageSourceCandidates(src, true, imageId);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const [scale, setScale] = useState<number>(ZOOM_MIN);
  const [offset, setOffset] = useState<PanOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const scaleRef = useRef<number>(ZOOM_MIN);
  const offsetRef = useRef<PanOffset>({ x: 0, y: 0 });

  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    origX: number;
    origY: number;
  } | null>(null);
  const touchPanRef = useRef<{
    x: number;
    y: number;
    origX: number;
    origY: number;
  } | null>(null);
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);

  const activeSrc = candidates[candidateIndex] || null;
  const hasImage = Boolean(activeSrc && !failed);
  const initials =
    (fallbackText || alt || 'PL')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0))
      .join('')
      .toUpperCase() || 'PL';

  const getContainerSize = useCallback(() => {
    const el = viewportRef.current;
    return {
      width: el?.clientWidth || 0,
      height: el?.clientHeight || 0
    };
  }, []);

  const applyScaleAndOffset = useCallback(
    (nextScale: number, nextOffset?: PanOffset) => {
      const clampedScale = clampZoomScale(nextScale);
      const clampedOffset =
        clampedScale <= ZOOM_MIN
          ? { x: 0, y: 0 }
          : clampPanOffset(nextOffset ?? offsetRef.current, clampedScale, getContainerSize());
      scaleRef.current = clampedScale;
      offsetRef.current = clampedOffset;
      setScale(clampedScale);
      setOffset(clampedOffset);
    },
    [getContainerSize]
  );

  // Reset zoom and image state whenever the selected player/photo identity changes
  useEffect(() => {
    setCandidateIndex(0);
    setLoaded(false);
    setFailed(false);
    setFullscreenOpen(false);
    setIsDragging(false);
    dragStartRef.current = null;
    touchPanRef.current = null;
    pinchStartRef.current = null;
    scaleRef.current = ZOOM_MIN;
    offsetRef.current = { x: 0, y: 0 };
    setScale(ZOOM_MIN);
    setOffset({ x: 0, y: 0 });
  }, [identity]);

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

  const handleZoomIn = useCallback(() => {
    if (!hasImage) return;
    applyScaleAndOffset(computeStepZoom(scaleRef.current, 'in', ZOOM_STEP));
  }, [applyScaleAndOffset, hasImage]);

  const handleZoomOut = useCallback(() => {
    if (!hasImage) return;
    applyScaleAndOffset(computeStepZoom(scaleRef.current, 'out', ZOOM_STEP));
  }, [applyScaleAndOffset, hasImage]);

  const handleResetZoom = useCallback(() => {
    applyScaleAndOffset(ZOOM_MIN, { x: 0, y: 0 });
  }, [applyScaleAndOffset]);

  // Non-passive wheel & touch listeners to prevent accidental page scrolling while zooming/panning
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !hasImage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const direction = e.deltaY < 0 ? 'in' : 'out';
      const next = computeStepZoom(scaleRef.current, direction, WHEEL_ZOOM_STEP);
      applyScaleAndOffset(next);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStartRef.current = {
          dist: Math.hypot(dx, dy),
          startScale: scaleRef.current
        };
        touchPanRef.current = null;
      } else if (e.touches.length === 1 && scaleRef.current > ZOOM_MIN) {
        e.preventDefault();
        touchPanRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          origX: offsetRef.current.x,
          origY: offsetRef.current.y
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartRef.current) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const nextScale = computePinchZoom(
          pinchStartRef.current.startScale,
          pinchStartRef.current.dist,
          dist
        );
        applyScaleAndOffset(nextScale);
      } else if (e.touches.length === 1 && touchPanRef.current && scaleRef.current > ZOOM_MIN) {
        e.preventDefault();
        const nextOffset = {
          x: touchPanRef.current.origX + (e.touches[0].clientX - touchPanRef.current.x),
          y: touchPanRef.current.origY + (e.touches[0].clientY - touchPanRef.current.y)
        };
        applyScaleAndOffset(scaleRef.current, nextOffset);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartRef.current = null;
      }
      if (e.touches.length === 0) {
        touchPanRef.current = null;
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    el.addEventListener('touchcancel', onTouchEnd);

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [applyScaleAndOffset, hasImage]);

  const handleImageError = () => {
    if (candidateIndex + 1 < candidates.length) {
      setCandidateIndex((idx) => idx + 1);
      setLoaded(false);
    } else {
      setFailed(true);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || scaleRef.current <= ZOOM_MIN || !hasImage) return;
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      origX: offsetRef.current.x,
      origY: offsetRef.current.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !isDragging || !dragStartRef.current) return;
    if (dragStartRef.current.pointerId !== e.pointerId) return;
    const nextOffset = {
      x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y)
    };
    applyScaleAndOffset(scaleRef.current, nextOffset);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current?.pointerId === e.pointerId) {
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!hasImage) return;
    const nextScale = getNextDoubleClickZoom(scaleRef.current);
    applyScaleAndOffset(nextScale, nextScale <= ZOOM_MIN ? { x: 0, y: 0 } : offsetRef.current);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasImage) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      handleZoomIn();
    } else if (e.key === '-') {
      e.preventDefault();
      handleZoomOut();
    } else if (e.key === '0') {
      e.preventDefault();
      handleResetZoom();
    }
  };

  const fitClass = objectFit === 'cover' ? 'object-cover' : 'object-contain';
  const posClass = objectPosition === 'top' ? 'object-top' : 'object-center';
  const isZoomed = scale > ZOOM_MIN;
  const zoomPct = Math.round(scale * 100);

  return (
    <>
      <div
        ref={viewportRef}
        tabIndex={hasImage ? 0 : undefined}
        role={hasImage ? 'region' : undefined}
        aria-label={hasImage ? `Zoomable photograph of ${alt}, currently at ${zoomPct}%` : undefined}
        onKeyDown={handleKeyDown}
        onClick={(e) => {
          if (hasImage) e.stopPropagation();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        style={{ touchAction: isZoomed ? 'none' : 'pan-y' }}
        className={`relative overflow-hidden bg-gradient-to-tr from-[#2A0609] via-[#3B090D] to-[#650F13] flex items-center justify-center select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C56C] ${
          hasImage ? (isZoomed ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in') : ''
        } ${className}`}
      >
        {hasImage && activeSrc ? (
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
              draggable={false}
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
              onError={handleImageError}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                transformOrigin: 'center center',
                transition: isDragging || pinchStartRef.current ? 'none' : 'transform 140ms ease-out'
              }}
              className={`w-full h-full ${fitClass} ${posClass} will-change-transform ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center font-display font-black text-5xl sm:text-6xl text-[#F0C56C] select-none">
            {initials}
          </div>
        )}

        {/* Non-zoomed top overlay badges (e.g., Lot # / Player # on Broadcast Display) */}
        {topOverlay && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-20">
            {topOverlay}
          </div>
        )}

        {/* Inline Zoom Controls Toolbar */}
        {showControls && hasImage && (
          <div
            className="absolute bottom-2 right-2 z-20 flex items-center gap-1 rounded-xl bg-[#2A0609]/88 backdrop-blur-md border border-[#D99A27]/75 px-1.5 py-1 shadow-lg"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={scale <= ZOOM_MIN}
              aria-label="Zoom out"
              title="Zoom out (-)"
              className="w-7 h-7 rounded-lg bg-[#560D12] hover:bg-[#8D1619] disabled:opacity-40 disabled:cursor-not-allowed text-[#FFF7E6] border border-[#B77B28]/50 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5 text-[#F0C56C]" />
            </button>

            <span
              className="min-w-[40px] text-center font-mono text-[10px] font-black text-[#F0C56C] tabular-nums select-none"
              aria-live="polite"
            >
              {zoomPct}%
            </span>

            <button
              type="button"
              onClick={handleZoomIn}
              disabled={scale >= ZOOM_MAX}
              aria-label="Zoom in"
              title="Zoom in (+)"
              className="w-7 h-7 rounded-lg bg-[#560D12] hover:bg-[#8D1619] disabled:opacity-40 disabled:cursor-not-allowed text-[#FFF7E6] border border-[#B77B28]/50 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#F0C56C]" />
            </button>

            <button
              type="button"
              onClick={handleResetZoom}
              disabled={!isZoomed && offset.x === 0 && offset.y === 0}
              aria-label="Reset zoom"
              title="Reset zoom (0)"
              className="h-7 px-2 rounded-lg bg-gradient-to-b from-[#F0C56C] to-[#D99A27] hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed text-[#3B090D] border border-[#FFF7E6]/40 flex items-center gap-1 text-[10px] font-black uppercase transition-all cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>

            {allowFullscreenModal && (
              <button
                type="button"
                onClick={() => setFullscreenOpen(true)}
                aria-label={`Open full-size photograph of ${alt}`}
                title="Open full-size viewer"
                className="w-7 h-7 rounded-lg bg-[#560D12] hover:bg-[#8D1619] text-[#FFF7E6] border border-[#B77B28]/50 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3 h-3 text-[#F0C56C]" />
              </button>
            )}
          </div>
        )}
      </div>

      {fullscreenOpen && (
        <ImageZoomViewerModal
          isOpen={fullscreenOpen}
          onClose={() => setFullscreenOpen(false)}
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
