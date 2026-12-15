import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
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

import { ChainSpinView } from '@/components/modes/ChainSpinView';
import { MysteryBoxView } from '@/components/modes/MysteryBoxView';
import { RoomClient } from '@/components/room/RoomClient';
import type {
  ChainSpinState,
  SanitizedMysteryBoxView,
  SanitizedRoomState,
} from '@/lib/types';

function makeChainSpinRoom(
  overrides: Partial<SanitizedRoomState> = {},
  chainSpinOverrides: Partial<ChainSpinState> = {},
): SanitizedRoomState {
  return {
    code: 'SPIN',
    roomName: 'Holiday Spin',
    mode: 'chain_spin',
    phase: 'playing',
    version: 2,
    hostPin: null,
    hostIsPlaying: true,
    me: {
      id: 'p1',
      name: 'Alex',
      isHost: false,
      isPlaying: true,
      hint: null,
    },
    players: [
      { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: false },
      { id: 'p2', name: 'Ben', isHost: false, isPlaying: true, hasHint: false },
      { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hasHint: false },
    ],
    activePlayerCount: 3,
    minPlayers: 3,
    maxPlayers: 60,
    missingHintNames: [],
    chainSpin: {
      startPlayerId: 'p1',
      currentSpinnerId: 'p1',
      unvisitedIds: ['p2', 'p3'],
      chain: [],
      lastSpin: null,
      loopClosed: false,
      ...chainSpinOverrides,
    },
    mysteryBox: null,
    scratchTrade: null,
    handoff: null,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

function makeMysteryBoxRoom(
  overrides: Partial<SanitizedRoomState> = {},
  mbOverrides: Partial<SanitizedMysteryBoxView> = {},
): SanitizedRoomState {
  return {
    code: 'MBOX',
    roomName: 'Mystery Party',
    mode: 'mystery_box',
    phase: 'playing',
    version: 3,
    hostPin: null,
    hostIsPlaying: true,
    me: {
      id: 'p1',
      name: 'Alex',
      isHost: false,
      isPlaying: true,
      hint: { emoji: '🧣', word: 'Warm' },
    },
    players: [
      { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: true },
      { id: 'p2', name: 'Ben', isHost: false, isPlaying: true, hasHint: true },
      { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hasHint: true },
    ],
    activePlayerCount: 3,
    minPlayers: 3,
    maxPlayers: 60,
    missingHintNames: [],
    chainSpin: null,
    mysteryBox: {
      boxes: [
        {
          boxId: 'b1',
          emoji: '🧣',
          hint: 'Warm',
          ownerId: null,
          ownerName: null,
          claimedById: null,
          claimedByName: null,
          openedOrder: null,
          isMine: true,
        },
        {
          boxId: 'b2',
          emoji: '🍫',
          hint: 'Sweet',
          ownerId: null,
          ownerName: null,
          claimedById: null,
          claimedByName: null,
          openedOrder: null,
          isMine: false,
        },
        {
          boxId: 'b3',
          emoji: '🕯️',
          hint: 'Cozy',
          ownerId: null,
          ownerName: null,
          claimedById: null,
          claimedByName: null,
          openedOrder: null,
          isMine: false,
        },
      ],
      turnOrder: ['p1', 'p2', 'p3'],
      currentTurnIndex: 0,
      currentPlayerId: 'p1',
      stage: 'picking',
      mustSwap: false,
      validSwapTargetIds: [],
      lastEvent: null,
      ...mbOverrides,
    },
    scratchTrade: null,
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

describe('ChainSpinView and MysteryBoxView', () => {
  beforeEach(() => {
    pushMock.mockReset();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('dispatches spin, close_loop for final player, and confirmed host_spin_for_current', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);

    const { container, rerender } = render(
      <ChainSpinView
        state={makeChainSpinRoom()}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByText(/alex spins first!/i)).toBeInTheDocument();
    expect(container.querySelectorAll('svg path').length).toBe(2);

    await user.click(screen.getByRole('button', { name: /^spin$/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'spin' });

    // Rerender with spinId: 1: p2 stays on the wheel and lands under top 12 o'clock pointer for 2400ms before settling to ['p3']
    onAction.mockClear();
    vi.useFakeTimers();
    rerender(
      <ChainSpinView
        state={makeChainSpinRoom(
          {
            me: { id: 'p2', name: 'Ben', isHost: false, isPlaying: true, hint: null },
          },
          {
            currentSpinnerId: 'p2',
            unvisitedIds: ['p3'],
            chain: [{ giverId: 'p2', receiverId: 'p1' }],
            lastSpin: { spinnerId: 'p1', selectedId: 'p2', spinId: 1 },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(
      screen.getByText(/ben, hand your gift to alex! next up: ben spins\./i),
    ).toBeInTheDocument();
    const wheelSvg = container.querySelector('svg');
    expect(wheelSvg).not.toBeNull();
    expect(container.querySelectorAll('svg path').length).toBe(2);
    expect(Array.from(container.querySelectorAll('svg text')).map((el) => el.textContent)).toEqual([
      'Ben',
      'Cara',
    ]);

    const rotorDuringSpin = container.querySelector('svg > g') as SVGGElement | null;
    expect(rotorDuringSpin).not.toBeNull();
    const spinTransformMatch = rotorDuringSpin!.style.transform.match(/rotate\(([-\d.]+)deg\)/);
    expect(spinTransformMatch).not.toBeNull();
    const spinRotationDeg = Number(spinTransformMatch![1]);
    // Pre-spin wheel has ['p2', 'p3']: sliceDeg = 180, p2 midDeg = 90 -> midDeg + rotation === 0 (mod 360)
    expect((90 + spinRotationDeg) % 360).toBe(0);
    // Spin button for currentSpinnerId remains interactive during the 2400ms reveal window
    expect(screen.getByRole('button', { name: /^spin$/i })).toBeEnabled();

    act(() => {
      vi.advanceTimersByTime(2400);
    });
    vi.useRealTimers();

    expect(container.querySelectorAll('svg path').length).toBe(0);
    expect(container.querySelectorAll('svg circle').length).toBeGreaterThanOrEqual(1);
    const rotorSettled = container.querySelector('svg > g') as SVGGElement | null;
    expect(rotorSettled!.style.transform).toBe('rotate(0deg)');
    expect(Array.from(container.querySelectorAll('svg text')).map((el) => el.textContent)).toEqual([
      'Cara',
    ]);

    // Rerender as final player (unvisitedIds: [])
    rerender(
      <ChainSpinView
        state={makeChainSpinRoom(
          {
            me: { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hint: null },
          },
          {
            currentSpinnerId: 'p3',
            unvisitedIds: [],
            chain: [
              { giverId: 'p2', receiverId: 'p1' },
              { giverId: 'p3', receiverId: 'p2' },
            ],
            lastSpin: { spinnerId: 'p2', selectedId: 'p3', spinId: 2 },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /close the loop/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'close_loop' });

    // Rerender as host while Ben is current spinner
    onAction.mockClear();
    rerender(
      <ChainSpinView
        state={makeChainSpinRoom(
          {
            me: { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hint: null },
          },
          {
            currentSpinnerId: 'p2',
            unvisitedIds: ['p3'],
            chain: [{ giverId: 'p2', receiverId: 'p1' }],
            lastSpin: { spinnerId: 'p1', selectedId: 'p2', spinId: 1 },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /spin for ben/i }));
    expect(onAction).not.toHaveBeenCalled();

    // Confirm resets when currentSpinnerId/spinId changes
    rerender(
      <ChainSpinView
        state={makeChainSpinRoom(
          {
            me: { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hint: null },
          },
          {
            currentSpinnerId: 'p2',
            unvisitedIds: ['p3'],
            chain: [{ giverId: 'p2', receiverId: 'p1' }],
            lastSpin: { spinnerId: 'p1', selectedId: 'p2', spinId: 9 },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );
    expect(screen.queryByRole('button', { name: /confirm/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /spin for ben/i }));
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_spin_for_current' });

    // Rerender in finished phase with handoff + numbered visual chain
    onAction.mockClear();
    rerender(
      <ChainSpinView
        state={makeChainSpinRoom(
          {
            phase: 'finished',
            me: { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hint: null },
            handoff: {
              receiveFrom: { playerId: 'p2', name: 'Ben', hint: null },
              giveTo: { playerId: 'p3', name: 'Cara' },
            },
          },
          {
            currentSpinnerId: 'p3',
            unvisitedIds: [],
            chain: [
              { giverId: 'p2', receiverId: 'p1' },
              { giverId: 'p3', receiverId: 'p2' },
              { giverId: 'p1', receiverId: 'p3' },
            ],
            lastSpin: { spinnerId: 'p2', selectedId: 'p3', spinId: 2 },
            loopClosed: true,
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByText(/you receive from/i)).toBeInTheDocument();
    expect(screen.getByText('01')).toBeInTheDocument();
    expect(screen.getByText('02')).toBeInTheDocument();
    expect(screen.getByText('03')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /play again/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'play_again' });
  });

  it('disables own box on turns T_1..T_{N-1}, picks other boxes, and enforces mandatory Golden Swap UI', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);

    const { rerender } = render(
      <MysteryBoxView
        state={makeMysteryBoxRoom()}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByRole('button', { name: /warm.*your gift/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /sweet/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'pick_box', boxId: 'b2' });

    // Rerender on turn T_N where own box unlocks and live reveal banner shows previous pick
    onAction.mockClear();
    rerender(
      <MysteryBoxView
        state={makeMysteryBoxRoom(
          {
            me: { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hint: { emoji: '🕯️', word: 'Cozy' } },
          },
          {
            currentTurnIndex: 2,
            currentPlayerId: 'p3',
            boxes: [
              {
                boxId: 'b1',
                emoji: '🧣',
                hint: 'Warm',
                ownerId: 'p1',
                ownerName: 'Alex',
                claimedById: 'p2',
                claimedByName: 'Ben',
                openedOrder: 2,
                isMine: false,
              },
              {
                boxId: 'b2',
                emoji: '🍫',
                hint: 'Sweet',
                ownerId: 'p2',
                ownerName: 'Ben',
                claimedById: 'p1',
                claimedByName: 'Alex',
                openedOrder: 1,
                isMine: false,
              },
              {
                boxId: 'b3',
                emoji: '🕯️',
                hint: 'Cozy',
                ownerId: null,
                ownerName: null,
                claimedById: null,
                claimedByName: null,
                openedOrder: null,
                isMine: true,
              },
            ],
            lastEvent: {
              type: 'unwrapped',
              actorName: 'Ben',
              boxId: 'b1',
              emoji: '🧣',
              hint: 'Warm',
              ownerName: 'Alex',
            },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(
      screen.getByText(/ben unwrapped 🧣 warm — brought by alex!/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/brought by alex · won by ben/i)).toBeInTheDocument();

    const finalOwnBox = screen.getByRole('button', { name: /cozy/i });
    expect(finalOwnBox).toBeEnabled();
    await user.click(finalOwnBox);
    expect(onAction).toHaveBeenCalledWith({ type: 'pick_box', boxId: 'b3' });

    // Rerender in mandatory golden_swap
    onAction.mockClear();
    rerender(
      <MysteryBoxView
        state={makeMysteryBoxRoom(
          {
            me: { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hint: { emoji: '🕯️', word: 'Cozy' } },
          },
          {
            currentTurnIndex: 2,
            currentPlayerId: 'p3',
            stage: 'golden_swap',
            mustSwap: true,
            validSwapTargetIds: ['p1', 'p2'],
            boxes: [
              {
                boxId: 'b1',
                emoji: '🧣',
                hint: 'Warm',
                ownerId: 'p1',
                ownerName: 'Alex',
                claimedById: 'p2',
                claimedByName: 'Ben',
                openedOrder: 2,
                isMine: false,
              },
              {
                boxId: 'b2',
                emoji: '🍫',
                hint: 'Sweet',
                ownerId: 'p2',
                ownerName: 'Ben',
                claimedById: 'p1',
                claimedByName: 'Alex',
                openedOrder: 1,
                isMine: false,
              },
              {
                boxId: 'b3',
                emoji: '🕯️',
                hint: 'Cozy',
                ownerId: 'p3',
                ownerName: 'Cara',
                claimedById: 'p3',
                claimedByName: 'Cara',
                openedOrder: 3,
                isMine: true,
              },
            ],
            lastEvent: {
              type: 'unwrapped',
              actorName: 'Cara',
              boxId: 'b3',
              emoji: '🕯️',
              hint: 'Cozy',
              ownerName: 'Cara',
            },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByText(/you found your own gift/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /keep/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /swap with alex/i }));
    expect(onAction).toHaveBeenCalledWith({
      type: 'golden_swap',
      decision: 'swap',
      targetPlayerId: 'p1',
    });

    // Rerender in N=3 no-valid-swap-target golden_swap + host rescue
    onAction.mockClear();
    rerender(
      <MysteryBoxView
        state={makeMysteryBoxRoom(
          {
            me: { id: 'p3', name: 'Cara', isHost: true, isPlaying: true, hint: { emoji: '🕯️', word: 'Cozy' } },
          },
          {
            currentTurnIndex: 2,
            currentPlayerId: 'p3',
            stage: 'golden_swap',
            mustSwap: false,
            validSwapTargetIds: [],
            boxes: [
              {
                boxId: 'b1',
                emoji: '🧣',
                hint: 'Warm',
                ownerId: 'p1',
                ownerName: 'Alex',
                claimedById: 'p3',
                claimedByName: 'Cara',
                openedOrder: 3,
                isMine: false,
              },
              {
                boxId: 'b2',
                emoji: '🍫',
                hint: 'Sweet',
                ownerId: 'p2',
                ownerName: 'Ben',
                claimedById: 'p1',
                claimedByName: 'Alex',
                openedOrder: 1,
                isMine: false,
              },
              {
                boxId: 'b3',
                emoji: '🕯️',
                hint: 'Cozy',
                ownerId: 'p3',
                ownerName: 'Cara',
                claimedById: 'p2',
                claimedByName: 'Ben',
                openedOrder: 2,
                isMine: true,
              },
            ],
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    await user.click(screen.getByRole('button', { name: /keep & finish/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'golden_swap', decision: 'keep' });

    onAction.mockClear();
    await user.click(screen.getByRole('button', { name: /finish \/ auto-swap for cara/i }));
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_act_for_current' });
  });

  it('wires ChainSpinView and MysteryBoxView into RoomClient for both playing and finished phases', async () => {
    localStorage.setItem(
      'gift-exchange:session:SPIN',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          joined: true,
          state: makeChainSpinRoom({ phase: 'playing' }),
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<RoomClient roomCode="SPIN" />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^spin$/i })).toBeInTheDocument();
    });

    cleanup();
    localStorage.setItem(
      'gift-exchange:session:MBOX',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        joined: true,
        state: makeMysteryBoxRoom({
          phase: 'finished',
          me: {
            id: 'p1',
            name: 'Alex',
            isHost: true,
            isPlaying: true,
            hint: { emoji: '🧣', word: 'Warm' },
          },
          handoff: {
            receiveFrom: {
              playerId: 'p2',
              name: 'Ben',
              hint: { emoji: '🍫', word: 'Sweet' },
            },
            giveTo: { playerId: 'p3', name: 'Cara' },
          },
        }, {
          stage: 'finished',
          currentPlayerId: null,
          boxes: [
            {
              boxId: 'b1',
              emoji: '🧣',
              hint: 'Warm',
              ownerId: 'p1',
              ownerName: 'Alex',
              claimedById: 'p3',
              claimedByName: 'Cara',
              openedOrder: 2,
              isMine: true,
            },
            {
              boxId: 'b2',
              emoji: '🍫',
              hint: 'Sweet',
              ownerId: 'p2',
              ownerName: 'Ben',
              claimedById: 'p1',
              claimedByName: 'Alex',
              openedOrder: 1,
              isMine: false,
            },
            {
              boxId: 'b3',
              emoji: '🕯️',
              hint: 'Cozy',
              ownerId: 'p3',
              ownerName: 'Cara',
              claimedById: 'p2',
              claimedByName: 'Ben',
              openedOrder: 3,
              isMine: false,
            },
          ],
        }),
      }),
    );

    render(<RoomClient roomCode="MBOX" />);
    await waitFor(() => {
      expect(screen.getByText(/you receive from/i)).toBeInTheDocument();
    });
    const grid = screen.getByLabelText(/mystery boxes/i);
    expect(within(grid).getByText(/brought by alex · won by cara/i)).toBeInTheDocument();
  });

  it('supports optional Golden Swap Keep It, host picking rescue, waiting states, and Scratch & Trade mode delegation', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);

    // Waiting player in Chain Spin cannot spin or use host rescue
    render(
      <ChainSpinView
        state={makeChainSpinRoom({
          me: { id: 'p2', name: 'Ben', isHost: false, isPlaying: true, hint: null },
        })}
        onAction={onAction}
        actionBusy={false}
      />,
    );
    expect(screen.getByText(/waiting for alex to spin/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^spin$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /spin for/i })).not.toBeInTheDocument();

    // Waiting player in Mystery Box sees disabled unopened boxes, and host sees picking rescue
    cleanup();
    const { rerender: rerenderMb } = render(
      <MysteryBoxView
        state={makeMysteryBoxRoom({
          me: { id: 'p2', name: 'Ben', isHost: true, isPlaying: true, hint: { emoji: '🍫', word: 'Sweet' } },
        })}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByRole('button', { name: /warm/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /cozy/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /pick random box for alex/i }));
    await user.click(screen.getByRole('button', { name: /confirm/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'host_act_for_current' });

    // Optional Golden Swap: Keep It vs Swap with Ben
    onAction.mockClear();
    rerenderMb(
      <MysteryBoxView
        state={makeMysteryBoxRoom(
          {
            me: { id: 'p3', name: 'Cara', isHost: false, isPlaying: true, hint: { emoji: '🕯️', word: 'Cozy' } },
          },
          {
            currentTurnIndex: 2,
            currentPlayerId: 'p3',
            stage: 'golden_swap',
            mustSwap: false,
            validSwapTargetIds: ['p2'],
            boxes: [
              {
                boxId: 'b1',
                emoji: '🧣',
                hint: 'Warm',
                ownerId: 'p1',
                ownerName: 'Alex',
                claimedById: 'p3',
                claimedByName: 'Cara',
                openedOrder: 3,
                isMine: false,
              },
              {
                boxId: 'b2',
                emoji: '🍫',
                hint: 'Sweet',
                ownerId: 'p2',
                ownerName: 'Ben',
                claimedById: 'p2',
                claimedByName: 'Ben',
                openedOrder: 1,
                isMine: false,
              },
            ],
            lastEvent: {
              type: 'kept',
              actorName: 'Cara',
              boxId: 'b1',
              emoji: '🧣',
              hint: 'Warm',
              ownerName: 'Alex',
            },
          },
        )}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.getByText(/cara kept 🧣 warm — brought by alex!/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /swap with ben/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /keep it/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'golden_swap', decision: 'keep' });

    // Verify RoomClient routes mode: 'scratch_trade' to ScratchTradeView (waiting state when scratchTrade is null)
    cleanup();
    localStorage.setItem(
      'gift-exchange:session:TRDE',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        joined: true,
        state: makeChainSpinRoom({
          code: 'TRDE',
          mode: 'scratch_trade',
          phase: 'playing',
          chainSpin: null,
        }),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<RoomClient roomCode="TRDE" />);
    await waitFor(() => {
      expect(screen.getByText(/waiting for scratch & trade state/i)).toBeInTheDocument();
    });
  });
});
