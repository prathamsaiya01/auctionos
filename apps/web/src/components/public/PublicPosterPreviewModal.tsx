'use client';

import React from 'react';
import { X } from 'lucide-react';
import { SoldPoster, SoldPosterData } from '@/components/ui/SoldPoster';

interface PublicPosterPreviewModalProps {
  posterData: SoldPosterData | null;
  onClose: () => void;
}

export function PublicPosterPreviewModal({
  posterData,
  onClose
}: PublicPosterPreviewModalProps) {
  if (!posterData) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative max-w-md w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close poster preview"
          className="absolute -top-3 -right-3 z-20 p-2 rounded-full bg-[#3B090D] border-2 border-[#D99A27] text-[#FFF7E6] hover:bg-[#B51E22] transition-colors shadow-xl cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <SoldPoster data={posterData} showDownloadButton={true} />
      </div>
    </div>
  );
}
