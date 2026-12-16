'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { getImageSourceCandidates } from '@/lib/mediaUrl';

export interface ImageZoomViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageId?: string;
  src?: string | null;
  alt: string;
  title?: string;
  subtitle?: string;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export function ImageZoomViewerModal({
  isOpen,
  onClose,
  imageId,
  src,
  alt,
  title,
  subtitle
}: ImageZoomViewerModalProps) {
  const effectiveImageId = imageId || src || alt;
  const candidates = getImageSourceCandidates(src, true, effectiveImageId);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);

  useEffect(() => {
    setCandidateIdx(0);
    setImgLoaded(false);
    setImgFailed(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [src, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(MAX_SCALE, Number((s + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(MIN_SCALE, Number((s - 0.5).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentSrc = candidates[candidateIdx] || null;

  const handleZoomIn = () => {
    setScale((s) => Math.min(MAX_SCALE, Number((s + 0.5).toFixed(2))));
  };

  const handleZoomOut = () => {
    setScale((s) => {
      const next = Math.max(MIN_SCALE, Number((s - 0.5).toFixed(2)));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleReset = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleImageError = () => {
    if (candidateIdx + 1 < candidates.length) {
      setCandidateIdx((i) => i + 1);
      setImgLoaded(false);
    } else {
      setImgFailed(true);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scale <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || scale <= 1) return;
    setOffset({
      x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y)
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartRef.current = {
        dist: Math.hypot(dx, dy),
        startScale: scale
      };
      dragStartRef.current = null;
    } else if (e.touches.length === 1 && scale > 1) {
      dragStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        origX: offset.x,
        origY: offset.y
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const nextDist = Math.hypot(dx, dy);
      if (pinchStartRef.current.dist > 0) {
        const ratio = nextDist / pinchStartRef.current.dist;
        const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, pinchStartRef.current.startScale * ratio));
        setScale(Number(clamped.toFixed(2)));
        if (clamped <= 1.02) {
          setOffset({ x: 0, y: 0 });
        }
      }
    } else if (e.touches.length === 1 && dragStartRef.current && scale > 1) {
      setOffset({
        x: dragStartRef.current.origX + (e.touches[0].clientX - dragStartRef.current.x),
        y: dragStartRef.current.origY + (e.touches[0].clientY - dragStartRef.current.y)
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
    }
    if (e.touches.length === 0) {
      dragStartRef.current = null;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Image viewer: ${title || alt}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#160305]/95 backdrop-blur-md text-[#FFF7E6]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 px-3 sm:px-6 py-3 border-b border-[#B77B28]/45 bg-[#2A0609]/95 shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-black font-display uppercase truncate text-[#FFF7E6]">
            {title || alt}
          </h3>
          {subtitle && (
            <p className="text-[11px] font-semibold text-[#F0C56C] truncate">{subtitle}</p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#560D12] hover:bg-[#8D1619] border border-[#B77B28]/60 text-[#FFF7E6] flex items-center justify-center gap-1.5 text-xs font-black uppercase cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
          <span className="hidden sm:inline">Close</span>
        </button>
      </div>

      {/* Zoomable Viewport */}
      <div
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-3 sm:p-6 select-none ${
          scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
        }`}
        style={{ touchAction: 'none' }}
        onWheel={(e) => {
          e.preventDefault();
          if (e.deltaY < 0) handleZoomIn();
          else handleZoomOut();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            if (scale === 1) handleZoomIn();
            else handleReset();
          }
        }}
      >
        {currentSrc && !imgFailed ? (
          <>
            {!imgLoaded && (
              <div className="w-64 h-80 sm:w-80 sm:h-96 rounded-2xl bg-[#3B090D] border border-[#B77B28]/40 animate-pulse" />
            )}
            <img
              key={`${effectiveImageId}:${currentSrc}`}
              data-image-id={effectiveImageId}
              src={currentSrc}
              alt={alt}
              draggable={false}
              onLoad={() => setImgLoaded(true)}
              onError={handleImageError}
              style={{
                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                transition: isDragging || pinchStartRef.current ? 'none' : 'transform 160ms ease-out'
              }}
              className={`max-h-[75vh] max-w-[92vw] object-contain rounded-2xl shadow-2xl border-2 border-[#D99A27]/60 bg-[#260406] ${
                imgLoaded ? 'opacity-100' : 'opacity-0 absolute'
              }`}
            />
          </>
        ) : (
          <div className="p-8 rounded-2xl bg-[#3B090D] border-2 border-[#B77B28]/60 text-center space-y-2 max-w-sm">
            <span className="text-4xl font-display font-black text-[#F0C56C] block">
              {alt.slice(0, 2).toUpperCase()}
            </span>
            <p className="text-xs font-bold text-[#F4D79D]">
              Full resolution photograph is currently unavailable.
            </p>
          </div>
        )}
      </div>

      {/* Bottom Controls Toolbar */}
      <div className="px-3 sm:px-6 py-3 border-t border-[#B77B28]/45 bg-[#2A0609]/95 flex flex-wrap items-center justify-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={handleZoomOut}
          disabled={scale <= MIN_SCALE}
          aria-label="Zoom out"
          className="min-h-[44px] px-3.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] disabled:opacity-40 border border-[#B77B28]/60 text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
        >
          <ZoomOut className="w-4 h-4 text-[#F0C56C]" />
          <span>Zoom Out</span>
        </button>

        <span className="px-3 py-2 rounded-xl bg-[#1A0406] border border-[#B77B28]/50 font-mono text-xs font-black text-[#F0C56C] tabular-nums">
          {Math.round(scale * 100)}%
        </span>

        <button
          type="button"
          onClick={handleZoomIn}
          disabled={scale >= MAX_SCALE}
          aria-label="Zoom in"
          className="min-h-[44px] px-3.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] disabled:opacity-40 border border-[#B77B28]/60 text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
        >
          <ZoomIn className="w-4 h-4 text-[#F0C56C]" />
          <span>Zoom In</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset zoom to fit"
          className="min-h-[44px] px-3.5 rounded-xl bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#3B090D] border border-[#FFF7E6]/40 text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset Fit</span>
        </button>
      </div>
    </div>
  );
}
