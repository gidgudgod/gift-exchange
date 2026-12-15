import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

import { ScratchCard } from '@/components/modes/ScratchCard';
import { ScratchTradeView } from '@/components/modes/ScratchTradeView';
import { RoomClient } from '@/components/room/RoomClient';
import { TRADE_BLOCKED_NOTICE } from '@/lib/game/scratch-trade';
import type { SanitizedRoomState, SanitizedScratchTradeView } from '@/lib/types';

function makeScratchTradeRoom(
  overrides: Partial<SanitizedRoomState> = {},
  stOverrides: Partial<SanitizedScratchTradeView> = {},
): SanitizedRoomState {
  return {
    code: 'TRDE',
    roomName: 'Winter Swap',
    mode: 'scratch_trade',
    phase: 'playing',
    version: 4,
    hostPin: null,
    hostIsPlaying: true,
    me: {
      id: 'p2',
      name: 'Ben',
      isHost: false,
      isPlaying: true,
      hint: { emoji: '🎁', word: 'Shiny' },
    },
    players: [
      { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: true },
      { id: 'p2', name: 'Ben', isHost: false, isPlaying: true, hasHint: true },
      { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hasHint: true },
      { id: 'p4', name: 'Dana', isHost: false, isPlaying: true, hasHint: true },
    ],
    activePlayerCount: 4,
    minPlayers: 4,
    maxPlayers: 60,
    missingHintNames: [],
    chainSpin: null,
    mysteryBox: null,
    scratchTrade: {
      myGift: {
        giftId: 'gift-1',
        emoji: '🍫',
        hint: 'Sweet',
        ownerId: null,
        ownerName: null,
      },
      myScratched: false,
      myReady: false,
      players: [
        {
          id: 'p1',
          name: 'Alex',
          isHost: true,
          scratched: true,
          ready: true,
          heldGift: {
            giftId: 'gift-2',
            emoji: '☕',
            hint: 'Warm',
            ownerId: null,
            ownerName: null,
          },
        },
        {
          id: 'p2',
          name: 'Ben',
          isHost: false,
          scratched: false,
          ready: false,
          heldGift: null,
        },
        {
          id: 'p3',
          name: 'Cara',
          isHost: false,
          scratched: true,
          ready: false,
          heldGift: {
            giftId: 'gift-3',
            emoji: '🕯️',
            hint: 'Cozy',
            ownerId: null,
            ownerName: null,
          },
        },
        {
          id: 'p4',
          name: 'Dana',
          isHost: false,
          scratched: false,
          ready: false,
          heldGift: null,
        },
      ],
      incomingOffers: [],
      outgoingOffer: null,
      scratchedCount: 2,
      readyCount: 1,
      totalPlayers: 4,
      revealed: false,
      ...stOverrides,
    },
    handoff: null,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('ScratchTradeView', () => {
  beforeEach(() => {
    pushMock.mockReset();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('supports accessible Tap to Scratch fallback dispatching mark_scratched', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);

    const { container } = render(
      <ScratchTradeView
        state={makeScratchTradeRoom({
          me: {
            id: 'p1',
            name: 'Alex',
            isHost: true,
            isPlaying: true,
            hint: { emoji: '🎁', word: 'Shiny' },
          },
        })}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(getContextSpy).toHaveBeenCalledWith('2d');
    expect(screen.getByText(/03 · Scratch & Trade/i)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 4 scratched · 1 \/ 4 ready/i)).toBeInTheDocument();

    // Pointer rubbing under null 2D context safely no-ops
    const canvas = container.querySelector('canvas')!;
    expect(canvas).not.toBeNull();
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 80, clientY: 80 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 80, clientY: 80 });
    expect(onAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /tap to scratch/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'mark_scratched' });
  });

  it('handles ScratchCard pointer rubbing threshold (>= 45% cleared) and draws flat zine coat without gradients', () => {
    const onScratched = vi.fn();
    const clearedAlpha = new Uint8ClampedArray(360 * 200 * 4);
    // Start fully opaque (alpha 255)
    for (let i = 3; i < clearedAlpha.length; i += 4) {
      clearedAlpha[i] = 255;
    }

    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      globalCompositeOperation: 'source-over',
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
      createLinearGradient: vi.fn(),
      createRadialGradient: vi.fn(),
      getImageData: vi.fn(() => ({ data: clearedAlpha })),
    };

    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);

    const { container } = render(
      <ScratchCard emoji="🍫" hint="Sweet" onScratched={onScratched} busy={false} />,
    );

    expect(getContextSpy).toHaveBeenCalledWith('2d');
    expect(fakeCtx.createLinearGradient).not.toHaveBeenCalled();
    expect(fakeCtx.createRadialGradient).not.toHaveBeenCalled();
    expect(fakeCtx.fillText).toHaveBeenCalledWith(
      'SCRATCH TO REVEAL',
      expect.any(Number),
      expect.any(Number),
    );

    const canvas = container.querySelector('canvas')!;
    expect(canvas).not.toBeNull();

    // Rub 25% of pixels -> should NOT trigger onScratched yet
    const totalPixels = 360 * 200;
    for (let p = 0; p < Math.floor(totalPixels * 0.25); p++) {
      clearedAlpha[p * 4 + 3] = 0;
    }
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 60, clientY: 40 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 60, clientY: 40 });
    expect(onScratched).not.toHaveBeenCalled();

    // Rub past 45% -> triggers onScratched once
    for (let p = 0; p < Math.ceil(totalPixels * 0.46); p++) {
      clearedAlpha[p * 4 + 3] = 0;
    }
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 140, clientY: 80 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 180, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 180, clientY: 100 });
    expect(onScratched).toHaveBeenCalledTimes(1);
  });

  it('renders Trading Floor, incoming swap banner, Ready toggle, and Host Lock & Reveal confirmation', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);

    const tradingState = makeScratchTradeRoom(
      {
        me: {
          id: 'p2',
          name: 'Ben',
          isHost: true,
          isPlaying: true,
          hint: { emoji: '🎁', word: 'Shiny' },
        },
      },
      {
        myScratched: true,
        myReady: false,
        scratchedCount: 2,
        readyCount: 1,
        totalPlayers: 4,
        incomingOffers: [
          {
            id: 'off1',
            fromPlayerId: 'p1',
            fromPlayerName: 'Alex',
            toPlayerId: 'p2',
            toPlayerName: 'Ben',
            fromGift: { emoji: '☕', hint: 'Warm' },
            toGift: { emoji: '🍫', hint: 'Sweet' },
            createdAt: 1700000000100,
          },
        ],
        outgoingOffer: {
          id: 'out1',
          fromPlayerId: 'p2',
          fromPlayerName: 'Ben',
          toPlayerId: 'p3',
          toPlayerName: 'Cara',
          fromGift: { emoji: '🍫', hint: 'Sweet' },
          toGift: { emoji: '🕯️', hint: 'Cozy' },
          createdAt: 1700000000200,
        },
        players: [
          {
            id: 'p1',
            name: 'Alex',
            isHost: true,
            scratched: true,
            ready: true,
            heldGift: { giftId: 'gift-2', emoji: '☕', hint: 'Warm', ownerId: null, ownerName: null },
          },
          {
            id: 'p2',
            name: 'Ben',
            isHost: false,
            scratched: true,
            ready: false,
            heldGift: { giftId: 'gift-1', emoji: '🍫', hint: 'Sweet', ownerId: null, ownerName: null },
          },
          {
            id: 'p3',
            name: 'Cara',
            isHost: false,
            scratched: true,
            ready: false,
            heldGift: { giftId: 'gift-3', emoji: '🕯️', hint: 'Cozy', ownerId: null, ownerName: null },
          },
          {
            id: 'p4',
            name: 'Dana',
            isHost: false,
            scratched: false,
            ready: false,
            heldGift: null,
          },
        ],
      },
    );

    const { rerender } = render(
      <ScratchTradeView state={tradingState} onAction={onAction} actionBusy={false} />,
    );

    expect(screen.getByText(/Alex wants to swap their ☕ Warm for your 🍫 Sweet/)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 4 scratched · 1 \/ 4 ready/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^accept$/i }));
    expect(onAction).toHaveBeenCalledWith({
      type: 'respond_trade',
      offerId: 'off1',
      decision: 'accept',
    });

    await user.click(screen.getByRole('button', { name: /^decline$/i }));
    expect(onAction).toHaveBeenCalledWith({
      type: 'respond_trade',
      offerId: 'off1',
      decision: 'decline',
    });

    await user.click(screen.getByRole('button', { name: /i'm happy \/ ready/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'set_ready', ready: true });

    await user.click(screen.getByRole('button', { name: /cancel offer/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'cancel_trade', offerId: 'out1' });

    const roster = screen.getByRole('list');
    expect(within(roster).getByText('Scratching')).toBeInTheDocument();
    expect(within(roster).getAllByText('Open to Trade').length).toBeGreaterThanOrEqual(1);
    expect(within(roster).getByText('Ready')).toBeInTheDocument();

    const alexRow = within(roster).getByText('Alex').closest('li')!;
    await user.click(within(alexRow).getByRole('button', { name: /^offer swap$/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'propose_trade', toPlayerId: 'p1' });

    const danaRow = within(roster).getByText('Dana').closest('li')!;
    expect(within(danaRow).queryByRole('button', { name: /offer swap/i })).not.toBeInTheDocument();

    // Host Lock & Reveal shows inline confirmation when not everyone is scratched & ready
    onAction.mockClear();
    await user.click(screen.getByRole('button', { name: /lock & reveal/i }));
    expect(onAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /confirm reveal/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_reveal' });

    // When all players are scratched & ready, Lock & Reveal dispatches host_reveal immediately
    onAction.mockClear();
    rerender(
      <ScratchTradeView
        state={makeScratchTradeRoom(
          {
            me: {
              id: 'p2',
              name: 'Ben',
              isHost: true,
              isPlaying: true,
              hint: { emoji: '🎁', word: 'Shiny' },
            },
          },
          {
            myScratched: true,
            myReady: true,
            scratchedCount: 4,
            readyCount: 4,
            totalPlayers: 4,
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: /i'm happy \/ ready/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'set_ready', ready: false });

    onAction.mockClear();
    await user.click(screen.getByRole('button', { name: /lock & reveal/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_reveal' });
  });

  it('wires ScratchTradeView into RoomClient for playing, finished reveal grid, and Caution Yellow blocked-swap notice', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'gift-exchange:session:TRDE',
      JSON.stringify({ playerId: 'p2', playerSecret: 'sec-2' }),
    );

    const tradingState = makeScratchTradeRoom(
      {
        me: {
          id: 'p2',
          name: 'Ben',
          isHost: false,
          isPlaying: true,
          hint: { emoji: '🎁', word: 'Shiny' },
        },
      },
      {
        myScratched: true,
        scratchedCount: 4,
        readyCount: 2,
        totalPlayers: 4,
        incomingOffers: [
          {
            id: 'off1',
            fromPlayerId: 'p1',
            fromPlayerName: 'Alex',
            toPlayerId: 'p2',
            toPlayerName: 'Ben',
            fromGift: { emoji: '☕', hint: 'Warm' },
            toGift: { emoji: '🍫', hint: 'Sweet' },
            createdAt: 1700000000100,
          },
        ],
      },
    );

    const afterBlockedAccept = makeScratchTradeRoom(
      {
        version: 5,
        me: {
          id: 'p2',
          name: 'Ben',
          isHost: false,
          isPlaying: true,
          hint: { emoji: '🎁', word: 'Shiny' },
        },
      },
      {
        myScratched: true,
        scratchedCount: 4,
        readyCount: 2,
        totalPlayers: 4,
        incomingOffers: [],
      },
    );

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ joined: true, state: tradingState }))
      .mockResolvedValueOnce(
        jsonResponse({ state: afterBlockedAccept, notice: TRADE_BLOCKED_NOTICE }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<RoomClient roomCode="TRDE" />);

    await waitFor(() => {
      expect(screen.getByText(/Alex wants to swap their ☕ Warm for your 🍫 Sweet/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^accept$/i }));
    await waitFor(() => {
      expect(screen.getByText(TRADE_BLOCKED_NOTICE)).toBeInTheDocument();
    });
    const noticeBanner = screen.getByText(TRADE_BLOCKED_NOTICE).closest('[role="status"]');
    expect(noticeBanner).toHaveClass('bg-caution-yellow');

    // Finished phase through RoomClient renders HandoffCard + complete reveal grid
    cleanup();
    localStorage.setItem(
      'gift-exchange:session:TRDE',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        joined: true,
        state: makeScratchTradeRoom(
          {
            phase: 'finished',
            me: {
              id: 'p1',
              name: 'Alex',
              isHost: true,
              isPlaying: true,
              hint: { emoji: '☕', word: 'Warm' },
            },
            handoff: {
              receiveFrom: {
                playerId: 'p2',
                name: 'Ben',
                hint: { emoji: '🍫', word: 'Sweet' },
              },
              giveTo: { playerId: 'p3', name: 'Cara' },
            },
          },
          {
            revealed: true,
            myScratched: true,
            scratchedCount: 4,
            readyCount: 4,
            players: [
              {
                id: 'p1',
                name: 'Alex',
                isHost: true,
                scratched: true,
                ready: true,
                heldGift: {
                  giftId: 'gift-1',
                  emoji: '🍫',
                  hint: 'Sweet',
                  ownerId: 'p2',
                  ownerName: 'Ben',
                },
              },
              {
                id: 'p2',
                name: 'Ben',
                isHost: false,
                scratched: true,
                ready: true,
                heldGift: {
                  giftId: 'gift-3',
                  emoji: '🕯️',
                  hint: 'Cozy',
                  ownerId: 'p3',
                  ownerName: 'Cara',
                },
              },
            ],
          },
        ),
      }),
    );

    render(<RoomClient roomCode="TRDE" />);
    await waitFor(() => {
      expect(screen.getByText(/you receive from/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/brought by ben/i)).toBeInTheDocument();
    expect(screen.getByText(/brought by cara/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /play again/i })).toBeInTheDocument();
  });

  it('renders read-only Trading Floor + Host Lock & Reveal for MC-only host and supports Cancel on Confirm Reveal', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);

    render(
      <ScratchTradeView
        state={makeScratchTradeRoom(
          {
            hostIsPlaying: false,
            me: {
              id: 'host-mc',
              name: 'HostMC',
              isHost: true,
              isPlaying: false,
              hint: null,
            },
          },
          {
            myGift: null,
            myScratched: false,
            myReady: false,
            scratchedCount: 2,
            readyCount: 1,
            totalPlayers: 4,
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByText(/mc \/ host only/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tap to scratch/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /offer swap/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /i'm happy \/ ready/i })).not.toBeInTheDocument();
    expect(screen.getByText(/2 \/ 4 scratched · 1 \/ 4 ready/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /lock & reveal/i }));
    expect(screen.getByRole('button', { name: /confirm reveal/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(screen.queryByRole('button', { name: /confirm reveal/i })).not.toBeInTheDocument();
    expect(onAction).not.toHaveBeenCalled();
  });
});
