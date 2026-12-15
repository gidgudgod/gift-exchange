'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import QRCode from 'qrcode';

export interface RoomQrCodeProps {
  roomCode: string;
  joinUrl: string;
}

const QR_QUIET_ZONE = 2;

/**
 * Flat Paper White QR frame synchronously rendering native SVG <rect> modules with room code and Copy Link action.
 */
export function RoomQrCode({ roomCode, joinUrl }: RoomQrCodeProps) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const qrMatrix = useMemo(() => {
    if (!joinUrl) {
      return null;
    }
    try {
      const qr = QRCode.create(joinUrl, { errorCorrectionLevel: 'M' });
      const size = qr.modules.size;
      const rects: Array<{ x: number; y: number }> = [];
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          if (qr.modules.get(row, col)) {
            rects.push({ x: col, y: row });
          }
        }
      }
      return { size, rects };
    } catch {
      return null;
    }
  }, [joinUrl]);

  async function handleCopyLink() {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      // Ignore clipboard permission errors in restricted browsers.
    }
  }

  const totalSize = qrMatrix ? qrMatrix.size + QR_QUIET_ZONE * 2 : 0;

  return (
    <div className="bg-paper-white border-[1.5px] border-ink rounded-2xl p-4 space-y-4 text-center">
      {qrMatrix ? (
        <svg
          role="img"
          aria-label={`QR code to join room ${roomCode}`}
          viewBox={`0 0 ${totalSize} ${totalSize}`}
          shapeRendering="crispEdges"
          className="mx-auto block w-full max-w-[208px] aspect-square"
        >
          <rect width={totalSize} height={totalSize} fill="#ffffff" />
          {qrMatrix.rects.map(({ x, y }) => (
            <rect
              key={`${x}-${y}`}
              x={x + QR_QUIET_ZONE}
              y={y + QR_QUIET_ZONE}
              width={1}
              height={1}
              fill="#0e0e0e"
            />
          ))}
        </svg>
      ) : null}

      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
          Room Code
        </p>
        <p className="font-mono tracking-[0.12em] font-bold text-3xl sm:text-4xl text-ink tabular-nums">
          {roomCode}
        </p>
      </div>

      <button
        type="button"
        onClick={handleCopyLink}
        className="w-full min-h-12 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] active:border-[3px] px-5 py-3 text-base font-semibold text-ink inline-flex items-center justify-center gap-2 transition-[border-width] duration-100"
      >
        {copied ? (
          <>
            <Check className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            <span>Copied!</span>
          </>
        ) : (
          <>
            <Copy className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            <span>Copy Link</span>
          </>
        )}
      </button>
    </div>
  );
}
