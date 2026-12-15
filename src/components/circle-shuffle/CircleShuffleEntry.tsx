'use client';

import { useSearchParams } from 'next/navigation';
import { CircleShuffleGame } from '@/components/circle-shuffle/CircleShuffleGame';
import { buildStepHref } from '@/components/home/menu-flow';

/**
 * Client entry wrapper for /circle-shuffle that adds a Back link to Select Mode when entered from the home wizard.
 */
export function CircleShuffleEntry() {
  const searchParams = useSearchParams();
  const isFromMode = searchParams.get('from') === 'mode';

  return (
    <CircleShuffleGame
      backHref={isFromMode ? buildStepHref({ kind: 'mode', preselectedMode: 'circle_shuffle' }) : undefined}
    />
  );
}
