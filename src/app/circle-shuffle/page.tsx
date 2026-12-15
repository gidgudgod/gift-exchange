import { Suspense } from 'react';
import type { Metadata } from 'next';
import { CircleShuffleEntry } from '@/components/circle-shuffle/CircleShuffleEntry';
import { CircleShuffleGame } from '@/components/circle-shuffle/CircleShuffleGame';

export const metadata: Metadata = {
  title: 'Circle Shuffle — Gift Exchange',
  description:
    'Play Circle Shuffle on one phone with live passing prompts and a secret mystery buzzer.',
};

export default function CircleShufflePage() {
  return (
    <Suspense fallback={<CircleShuffleGame />}>
      <CircleShuffleEntry />
    </Suspense>
  );
}
