import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomClient } from '@/components/room/RoomClient';
import type { SanitizedRoomState } from '@/lib/types';

function makeRoomState(overrides: Partial<SanitizedRoomState> = {}): SanitizedRoomState {
  return {
    code: 'WXYZ',
    roomName: 'Holiday Swap',
    mode: 'chain_spin',
    phase: 'lobby',
    version: 1,
    hostPin: '4821',
    hostIsPlaying: true,
    me: {
      id: 'p1',
      name: 'Alex',
      isHost: true,
      isPlaying: true,
      hint: { emoji: '🎁', word: 'Cozy' },
    },
    players: [
      { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: true },
      { id: 'p2', name: 'Maya', isHost: false, isPlaying: true, hasHint: true },
      { id: 'p3', name: 'Sam', isHost: false, isPlaying: true, hasHint: true },
    ],
    activePlayerCount: 3,
    minPlayers: 3,
    maxPlayers: 60,
    missingHintNames: [],
    chainSpin: null,
    mysteryBox: null,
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

function notModifiedResponse(): Response {
  return new Response(null, { status: 304 });
}

async function flushAsync(rounds = 8): Promise<void> {
  await act(async () => {
    for (let i = 0; i < rounds; i++) {
      await Promise.resolve();
    }
  });
}

describe('RoomClient paused polling banner', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows finished pause banner after 2 minutes and resumes via Check Updates button', async () => {
    let returnLobby = false;
    const finishedState = makeRoomState({
      phase: 'finished',
      version: 5,
      handoff: {
        receiveFrom: { playerId: 'p2', name: 'Maya', hint: null },
        giveTo: { playerId: 'p3', name: 'Sam' },
      },
    });
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      if (fetchMock.mock.calls.length === 1) {
        return jsonResponse({ joined: true, state: finishedState });
      }
      if (returnLobby) {
        return jsonResponse({
          joined: true,
          state: makeRoomState({ phase: 'lobby', version: 6 }),
        });
      }
      return notModifiedResponse();
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(
      'gift-exchange:session:WXYZ',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );

    render(<RoomClient roomCode="WXYZ" />);
    await flushAsync();

    expect(screen.getByText(/you receive from/i)).toBeInTheDocument();
    expect(screen.queryByText(/live updates paused/i)).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });

    expect(screen.getByText('Round complete — live updates paused.')).toBeInTheDocument();
    const checkBtn = screen.getByRole('button', { name: 'Check Updates' });
    expect(checkBtn).toBeInTheDocument();

    returnLobby = true;
    await act(async () => {
      fireEvent.click(checkBtn);
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
      }
    });

    expect(screen.queryByText('Round complete — live updates paused.')).not.toBeInTheDocument();
    expect(screen.getByText('4821')).toBeInTheDocument();
  });

  it('shows idle pause banner after 10 minutes of inactivity and resumes via Resume Updates button', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      if (fetchMock.mock.calls.length === 1) {
        return jsonResponse({ joined: true, state: makeRoomState({ phase: 'lobby', version: 1 }) });
      }
      return notModifiedResponse();
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(
      'gift-exchange:session:WXYZ',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );

    render(<RoomClient roomCode="WXYZ" />);
    await flushAsync();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(620_000);
    });

    expect(screen.getByText('Live updates paused due to inactivity.')).toBeInTheDocument();
    const resumeBtn = screen.getByRole('button', { name: 'Resume Updates' });
    const callsBeforeResume = fetchMock.mock.calls.length;

    await act(async () => {
      fireEvent.click(resumeBtn);
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
      }
    });

    expect(fetchMock.mock.calls.length).toBe(callsBeforeResume + 1);
    expect(screen.queryByText('Live updates paused due to inactivity.')).not.toBeInTheDocument();
  });

  it('replaces reconnecting toast with error pause banner after 8 transient poll failures and recovers via Try Again', async () => {
    let shouldFail = false;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      if (fetchMock.mock.calls.length === 1) {
        return jsonResponse({ joined: true, state: makeRoomState({ phase: 'lobby', version: 1 }) });
      }
      if (shouldFail) {
        throw new TypeError('Offline');
      }
      return notModifiedResponse();
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(
      'gift-exchange:session:WXYZ',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );

    render(<RoomClient roomCode="WXYZ" />);
    await flushAsync();

    shouldFail = true;
    // 5s lobby poll -> failure 1, then backoff sum 2+4+8+16+30+30+30 = 120s -> failure 8 pauses
    await act(async () => {
      await vi.advanceTimersByTimeAsync(125_000);
    });

    expect(screen.getByText('Connection paused after repeated errors.')).toBeInTheDocument();
    expect(screen.queryByText(/reconnecting/i)).not.toBeInTheDocument();

    shouldFail = false;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
      }
    });

    expect(screen.queryByText('Connection paused after repeated errors.')).not.toBeInTheDocument();
  });

  it('does not render a duplicate paused banner when full-screen initial error card is shown', async () => {
    let shouldFail = true;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => {
      if (shouldFail) {
        throw new TypeError('Initial failure');
      }
      return jsonResponse({ joined: true, state: makeRoomState({ phase: 'lobby', version: 1 }) });
    });
    vi.stubGlobal('fetch', fetchMock);
    localStorage.setItem(
      'gift-exchange:session:WXYZ',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );

    render(<RoomClient roomCode="WXYZ" />);
    await flushAsync();

    // Advance past 7 retries (2+4+8+16+30+30+30 = 120s) -> 8 total failures, paused
    await act(async () => {
      await vi.advanceTimersByTimeAsync(125_000);
    });

    expect(screen.getByText('Could not load room')).toBeInTheDocument();
    expect(screen.queryByText('Connection paused after repeated errors.')).not.toBeInTheDocument();
    const tryAgainButtons = screen.getAllByRole('button', { name: 'Try Again' });
    expect(tryAgainButtons).toHaveLength(1);

    shouldFail = false;
    await act(async () => {
      fireEvent.click(tryAgainButtons[0]);
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
      }
    });

    expect(screen.queryByText('Could not load room')).not.toBeInTheDocument();
    expect(screen.getByText('4821')).toBeInTheDocument();
  });
});
