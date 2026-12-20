'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { PublicTournamentHub } from '@/components/public/PublicTournamentHub';

export default function PublicTournamentDetailPage() {
  const params = useParams();
  const id = params?.id as string;

  return <PublicTournamentHub tournamentId={id} />;
}
