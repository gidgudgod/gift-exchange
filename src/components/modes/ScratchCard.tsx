'use client';

import { useEffect, useRef, useState } from 'react';

export interface ScratchCardProps {
  emoji: string;
  hint: string;
  onScratched: () => void;
  busy: boolean;
}

interface Point {
  x: number;
  y: number;
}

const CLEAR_THRESHOLD = 0.45;
const BRUSH_RADIUS = 21;

function paintZineScratchCoat(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  const { width, height } = canvas;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0e0e0e';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-24 * Math.PI) / 180);
  const span = Math.hypot(width, height) + 64;
  const stripeColors = ['#2835f8', '#f4e9e1'] as const;
  let stripeIndex = 0;
  for (let x = -span; x < span; x += 48) {
    ctx.fillStyle = stripeColors[stripeIndex % 2]!;
    ctx.fillRect(x, -span, 18, span * 2);
    stripeIndex += 1;
  }
  ctx.restore();

  const labelWidth = Math.min(width - 32, 240);
  const labelHeight = 46;
  const labelX = (width - labelWidth) / 2;
  const labelY = (height - labelHeight) / 2;

  ctx.fillStyle = '#0e0e0e';
  ctx.fillRect(labelX, labelY, labelWidth, labelHeight);
  ctx.strokeStyle = '#f4e9e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(labelX, labelY, labelWidth, labelHeight);

  ctx.fillStyle = '#f4e9e1';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SCRATCH TO REVEAL', width / 2, height / 2);
}

/**
 * Strictly flat zine-style matte scratch card with pointer rub reveal (>= 45% cleared) and Tap to Scratch fallback.
 */
export function ScratchCard({ emoji, hint, onScratched, busy }: ScratchCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<Point | null>(null);
  const triggeredRef = useRef(false);
  const [scratchedLocally, setScratchedLocally] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || scratchedLocally) {
      return;
    }

    const width = canvas.clientWidth > 0 ? canvas.clientWidth : 360;
    const height = canvas.clientHeight > 0 ? canvas.clientHeight : 200;
    canvas.width = width;
    canvas.height = height;
    paintZineScratchCoat(canvas);
  }, [scratchedLocally]);

  function getCanvasPoint(
    canvas: HTMLCanvasElement,
    event: React.PointerEvent<HTMLCanvasElement>,
  ): Point {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function eraseSegment(canvas: HTMLCanvasElement, from: Point, to: Point): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#0e0e0e';
    ctx.fillStyle = '#0e0e0e';
    ctx.lineWidth = BRUSH_RADIUS * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(to.x, to.y, BRUSH_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }

  function evaluateClearedFraction(canvas: HTMLCanvasElement): void {
    if (triggeredRef.current || scratchedLocally) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx || typeof ctx.getImageData !== 'function') {
      return;
    }

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const totalPixels = Math.floor(data.length / 4);
    if (totalPixels === 0) {
      return;
    }

    let clearedPixels = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! < 128) {
        clearedPixels += 1;
      }
    }

    if (clearedPixels / totalPixels >= CLEAR_THRESHOLD) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      isDrawingRef.current = false;
      lastPointRef.current = null;
      setScratchedLocally(true);
      if (!triggeredRef.current && !busy) {
        triggeredRef.current = true;
        onScratched();
      }
    }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    if (!canvas || scratchedLocally || busy) {
      return;
    }
    if (typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic pointer ids without active capture in test environments.
      }
    }

    const point = getCanvasPoint(canvas, event);
    isDrawingRef.current = true;
    lastPointRef.current = point;
    eraseSegment(canvas, point, point);
    evaluateClearedFraction(canvas);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    if (!canvas || !isDrawingRef.current || scratchedLocally || busy) {
      return;
    }

    const nextPoint = getCanvasPoint(canvas, event);
    const prevPoint = lastPointRef.current ?? nextPoint;
    eraseSegment(canvas, prevPoint, nextPoint);
    lastPointRef.current = nextPoint;
    evaluateClearedFraction(canvas);
  }

  function handlePointerEnd(): void {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  }

  return (
    <div className="space-y-3">
      <div className="relative min-h-[200px] rounded-2xl">
        <div
          aria-hidden={!scratchedLocally}
          className="min-h-[200px] rounded-2xl bg-paper-white text-ink border-2 border-ink p-6 flex flex-col items-center justify-center gap-2 text-center"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
            Your Mystery Gift
          </p>
          <span aria-hidden="true" className="text-[48px] leading-none">
            {emoji}
          </span>
          <p className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink break-words">
            {hint}
          </p>
        </div>

        {!scratchedLocally ? (
          <canvas
            ref={canvasRef}
            aria-label="Scratch card coat — rub to reveal your gift or use Tap to Scratch below"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            className="absolute inset-0 h-full w-full rounded-2xl border-2 border-ink touch-none select-none cursor-crosshair"
          />
        ) : null}
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (!busy) {
            onScratched();
          }
        }}
        className="w-full min-h-12 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] active:border-[3px] px-5 py-3 text-base font-semibold tracking-[-0.015em] text-ink transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
      >
        {busy ? 'Revealing...' : 'Tap to Scratch'}
      </button>
    </div>
  );
}
