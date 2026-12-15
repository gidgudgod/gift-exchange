import type { Metadata } from 'next';
import { RoomClient } from '@/components/room/RoomClient';

export const metadata: Metadata = {
  title: 'Room — Gift Exchange',
  description: 'Join or host a live zero-prop gift exchange room.',
};

function normalizeRouteCode(rawCode: string): string {
  let decoded = rawCode;
  try {
    decoded = decodeURIComponent(rawCode);
  } catch {
    decoded = rawCode;
  }
  return decoded.trim().toUpperCase();
}

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const normalizedCode = normalizeRouteCode(code);

  return <RoomClient roomCode={normalizedCode} />;
}
