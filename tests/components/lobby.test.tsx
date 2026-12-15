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

import RoomPage from '@/app/room/[code]/page';
import { JoinOrReclaimView } from '@/components/room/JoinOrReclaimView';
import { LobbyView } from '@/components/room/LobbyView';
import { RoomClient } from '@/components/room/RoomClient';
import type { PublicRoomPreview, SanitizedRoomState } from '@/lib/types';

function makeRoomState(overrides: Partial<SanitizedRoomState> = {}): SanitizedRoomState {
  return {
    code: 'WXYZ',
    roomName: 'Winter Swap',
    mode: 'scratch_trade',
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
      { id: 'p3', name: 'Sam', isHost: false, isPlaying: true, hasHint: false },
    ],
    activePlayerCount: 3,
    minPlayers: 4,
    maxPlayers: 60,
    missingHintNames: ['Sam'],
    chainSpin: null,
    mysteryBox: null,
    scratchTrade: null,
    handoff: null,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

function makePreview(overrides: Partial<PublicRoomPreview> = {}): PublicRoomPreview {
  return {
    code: 'WXYZ',
    roomName: 'Winter Swap',
    mode: 'mystery_box',
    phase: 'lobby',
    version: 2,
    playerCount: 3,
    activePlayerCount: 3,
    requiresHint: true,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('LobbyView and JoinOrReclaimView', () => {
  beforeEach(() => {
    pushMock.mockReset();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('hides all player hints in lobby list, restricts Host PIN to host, and disables Scratch & Trade start with 3 players (Review Focus #4)', () => {
    const onAction = vi.fn().mockResolvedValue(true);
    const hostState = makeRoomState({
      mode: 'scratch_trade',
      hostPin: '4821',
      activePlayerCount: 3,
      minPlayers: 4,
      missingHintNames: ['Sam'],
      me: {
        id: 'p1',
        name: 'Alex',
        isHost: true,
        isPlaying: true,
        hint: { emoji: '🧣', word: 'Warm' },
      },
    });

    const { rerender } = render(
      <LobbyView state={hostState} onAction={onAction} actionBusy={false} />,
    );

    expect(screen.getByText('4821')).toBeInTheDocument();
    expect(screen.getByText(/need at least 4/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /auto-fill/i })).not.toBeInTheDocument();

    // Anti-spoiler: never expose any emoji or hint word in participant rows
    expect(screen.queryByText('Warm')).not.toBeInTheDocument();
    expect(screen.queryByText('🧣')).not.toBeInTheDocument();
    const roster = screen.getByRole('list');
    expect(within(roster).getAllByText('Gift Set')).toHaveLength(2);
    expect(within(roster).getByText('Needs Hint')).toBeInTheDocument();

    // Rerender as non-host (hostPin: null)
    const guestState = makeRoomState({
      mode: 'scratch_trade',
      hostPin: null,
      activePlayerCount: 3,
      minPlayers: 4,
      missingHintNames: ['Sam'],
      me: {
        id: 'p2',
        name: 'Maya',
        isHost: false,
        isPlaying: true,
        hint: { emoji: '🍫', word: 'Sweet' },
      },
    });

    rerender(<LobbyView state={guestState} onAction={onAction} actionBusy={false} />);

    expect(screen.queryByText('4821')).not.toBeInTheDocument();
    expect(screen.queryByText('Warm')).not.toBeInTheDocument();
    expect(screen.queryByText('Sweet')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /kick/i })).not.toBeInTheDocument();
  });

  it('offers Auto-fill missing hints (🎁 Mystery) & Start fallback (Review Focus #4)', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);
    const state = makeRoomState({
      mode: 'mystery_box',
      activePlayerCount: 3,
      minPlayers: 3,
      missingHintNames: ['Sam'],
    });

    const { rerender } = render(
      <LobbyView state={state} onAction={onAction} actionBusy={false} />,
    );

    expect(screen.getByRole('button', { name: /^start game$/i })).toBeDisabled();
    const autoFillBtn = screen.getByRole('button', { name: /auto-fill.*start/i });
    await user.click(autoFillBtn);
    expect(onAction).toHaveBeenCalledWith({ type: 'start_game', autoFillMissingHints: true });

    // Once all hints are set, normal Start Game is enabled and Auto-fill button is hidden
    onAction.mockClear();
    rerender(
      <LobbyView
        state={makeRoomState({
          mode: 'mystery_box',
          activePlayerCount: 3,
          minPlayers: 3,
          missingHintNames: [],
          players: [
            { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: true },
            { id: 'p2', name: 'Maya', isHost: false, isPlaying: true, hasHint: true },
            { id: 'p3', name: 'Sam', isHost: false, isPlaying: true, hasHint: true },
          ],
        })}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.queryByRole('button', { name: /auto-fill.*start/i })).not.toBeInTheDocument();
    const startBtn = screen.getByRole('button', { name: /^start game$/i });
    expect(startBtn).toBeEnabled();
    await user.click(startBtn);
    expect(onAction).toHaveBeenCalledWith({ type: 'start_game' });
  });

  it('dispatches mode settings, host MC toggle, kick_player, and in-lobby update_hint from LobbyView', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);
    const state = makeRoomState({
      mode: 'mystery_box',
      hostIsPlaying: true,
      activePlayerCount: 3,
      minPlayers: 3,
      missingHintNames: ['Alex'],
      me: {
        id: 'p1',
        name: 'Alex',
        isHost: true,
        isPlaying: true,
        hint: null,
      },
      players: [
        { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: false },
        { id: 'p2', name: 'Maya', isHost: false, isPlaying: true, hasHint: true },
        { id: 'p3', name: 'Sam', isHost: false, isPlaying: true, hasHint: true },
      ],
    });

    render(<LobbyView state={state} onAction={onAction} actionBusy={false} />);

    // Mode switcher calls update_settings
    await user.click(screen.getByRole('button', { name: /chain spin/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'update_settings', mode: 'chain_spin' });

    // Host participation toggle calls update_settings
    await user.click(screen.getByRole('button', { name: /host \/ mc only/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'update_settings', hostIsPlaying: false });

    // Kick button targets non-host player
    await user.click(screen.getByRole('button', { name: /kick maya/i }));
    expect(onAction).toHaveBeenCalledWith({ type: 'kick_player', targetPlayerId: 'p2' });

    // In-lobby GiftHintPicker is immediately open when me.hint is null and saves via update_hint
    await user.click(screen.getByRole('button', { name: 'Cozy' }));
    await user.click(screen.getByRole('button', { name: /save gift hint/i }));
    expect(onAction).toHaveBeenCalledWith({
      type: 'update_hint',
      hint: { emoji: '🎁', word: 'Cozy' },
    });
  });

  it('shows Reclaim Host 4-digit PIN form even when game already started and surfaces PIN_LOCKED retryAfterSeconds', async () => {
    const user = userEvent.setup();
    const onJoined = vi.fn();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: 'PIN_LOCKED',
            error: 'Locked out',
            retryAfterSeconds: 47,
          },
          429,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            playerId: 'p1',
            playerSecret: 'new-host-secret',
            hostPin: '4821',
            state: makeRoomState({ phase: 'playing' }),
          },
          200,
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <JoinOrReclaimView
        roomCode="WXYZ"
        preview={makePreview({ phase: 'playing' })}
        sessionExpiredMessage="Your previous session expired."
        onJoined={onJoined}
      />,
    );

    expect(screen.getByText(/your previous session expired/i)).toBeInTheDocument();
    expect(screen.getByText(/already started/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/your name/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reclaim host/i }));
    const pinInput = screen.getByLabelText(/4-digit host pin/i);
    expect(pinInput).toBeInTheDocument();
    expect(pinInput).toHaveAttribute('inputmode', 'numeric');
    expect(pinInput).toHaveAttribute('maxlength', '4');

    await user.type(pinInput, '9999');
    await user.click(screen.getByRole('button', { name: /reclaim host seat/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/47s/i);
    });
    expect(onJoined).not.toHaveBeenCalled();

    await user.clear(pinInput);
    await user.type(pinInput, '4821');
    await user.click(screen.getByRole('button', { name: /reclaim host seat/i }));

    await waitFor(() => {
      expect(onJoined).toHaveBeenCalledWith(
        { playerId: 'p1', playerSecret: 'new-host-secret' },
        expect.objectContaining({ code: 'WXYZ', phase: 'playing' }),
      );
    });
  });

  it('submits Join form in lobby phase and calls onJoined', async () => {
    const user = userEvent.setup();
    const onJoined = vi.fn();
    const joinedState = makeRoomState({ mode: 'mystery_box' });

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        {
          playerId: 'p4',
          playerSecret: 'sec-4',
          state: joinedState,
        },
        200,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <JoinOrReclaimView
        roomCode="WXYZ"
        preview={makePreview({ phase: 'lobby', requiresHint: true })}
        sessionExpiredMessage={null}
        onJoined={onJoined}
      />,
    );

    await user.type(screen.getByLabelText(/your name/i), 'Jordan');
    await user.click(screen.getByRole('button', { name: 'Sweet' }));
    await user.click(screen.getByRole('button', { name: /join room/i }));

    await waitFor(() => {
      expect(onJoined).toHaveBeenCalledWith(
        { playerId: 'p4', playerSecret: 'sec-4' },
        joinedState,
      );
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/rooms/WXYZ/join',
      expect.objectContaining({
        method: 'POST',
      }),
    );
  });

  it('renders RoomPage async params, RoomClient 404 card, and active lobby shell', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ code: 'ROOM_NOT_FOUND', error: 'Room not found or expired.' }, 404),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          joined: true,
          state: makeRoomState({ code: 'WXYZ', mode: 'chain_spin', hostPin: '4821' }),
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const pageElement = await RoomPage({
      params: Promise.resolve({ code: ' abcd ' }),
    });
    render(pageElement);

    expect(screen.getAllByText('ABCD').length).toBeGreaterThanOrEqual(1);
    await waitFor(() => {
      expect(screen.getByText(/room not found or expired/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');

    cleanup();
    localStorage.setItem(
      'gift-exchange:session:WXYZ',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );
    render(<RoomClient roomCode="wxyz" />);

    await waitFor(() => {
      expect(screen.getByText('4821')).toBeInTheDocument();
    });
    expect(screen.getByText('Gift Exchange')).toBeInTheDocument();
    expect(screen.getAllByText('WXYZ').length).toBeGreaterThanOrEqual(1);
  });

  it('allows editing an existing hint via Edit My Hint and renders finished handoff + notices in RoomClient', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn().mockResolvedValue(true);

    render(
      <LobbyView
        state={makeRoomState({
          mode: 'mystery_box',
          me: {
            id: 'p1',
            name: 'Alex',
            isHost: true,
            isPlaying: true,
            hint: { emoji: '🎁', word: 'Cozy' },
          },
        })}
        onAction={onAction}
        actionBusy={false}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Cozy' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /edit my hint/i }));
    await user.click(screen.getByRole('button', { name: 'Funny' }));
    await user.click(screen.getByRole('button', { name: /save gift hint/i }));
    expect(onAction).toHaveBeenCalledWith({
      type: 'update_hint',
      hint: { emoji: '🎁', word: 'Funny' },
    });

    cleanup();
    const finishedState = makeRoomState({
      code: 'KLMN',
      mode: 'chain_spin',
      phase: 'finished',
      hostPin: '4821',
      handoff: {
        receiveFrom: { playerId: 'p2', name: 'Maya', hint: null },
        giveTo: { playerId: 'p3', name: 'Sam' },
      },
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ joined: false, preview: makePreview({ code: 'KLMN' }) }))
      .mockResolvedValueOnce(
        jsonResponse({
          playerId: 'p1',
          playerSecret: 'sec-1',
          state: finishedState,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          state: makeRoomState({ code: 'KLMN', mode: 'chain_spin', phase: 'lobby' }),
          notice: 'Returned to lobby for a new round!',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<RoomClient roomCode="KLMN" />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /join room/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/your name/i), 'Alex');
    await user.click(screen.getByRole('button', { name: 'Cozy' }));
    await user.click(screen.getByRole('button', { name: /join room/i }));

    await waitFor(() => {
      expect(screen.getByText(/you receive from/i)).toBeInTheDocument();
    });
    expect(screen.getByText('Maya')).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /play again/i }));
    await waitFor(() => {
      expect(screen.getByText('Returned to lobby for a new round!')).toBeInTheDocument();
    });
  });

  it('guards JoinOrReclaimView forms against duplicate rapid submits and lets users dismiss RoomClient action error banners', async () => {
    const user = userEvent.setup();
    const onJoined = vi.fn();
    let resolveJoin!: (value: Response) => void;
    const pendingJoin = new Promise<Response>((res) => {
      resolveJoin = res;
    });
    let resolveReclaim!: (value: Response) => void;
    const pendingReclaim = new Promise<Response>((res) => {
      resolveReclaim = res;
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() => pendingJoin)
      .mockImplementationOnce(() => pendingReclaim);
    vi.stubGlobal('fetch', fetchMock);

    render(
      <JoinOrReclaimView
        roomCode="WXYZ"
        preview={makePreview({ phase: 'lobby', requiresHint: false })}
        sessionExpiredMessage={null}
        onJoined={onJoined}
      />,
    );

    await user.type(screen.getByLabelText(/your name/i), 'Jordan');
    const joinForm = screen.getByRole('button', { name: /join room/i }).closest('form')!;
    fireEvent.submit(joinForm);
    fireEvent.submit(joinForm);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveJoin(jsonResponse({ code: 'NAME_TAKEN', error: 'Name taken.' }, 409));
    await screen.findByText('Name taken.');

    await user.click(screen.getByRole('button', { name: /reclaim host/i }));
    await user.type(screen.getByLabelText(/4-digit host pin/i), '4821');
    const reclaimForm = screen.getByRole('button', { name: /reclaim host seat/i }).closest('form')!;
    fireEvent.submit(reclaimForm);
    fireEvent.submit(reclaimForm);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resolveReclaim(jsonResponse({ code: 'INVALID_PIN', error: 'Wrong PIN.' }, 403));
    await screen.findByText('Wrong PIN.');

    // Verify RoomClient action error ToastBanner is dismissible
    cleanup();
    localStorage.setItem(
      'gift-exchange:session:WXYZ',
      JSON.stringify({ playerId: 'p1', playerSecret: 'sec-1' }),
    );
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ joined: true, state: makeRoomState() }))
      .mockResolvedValueOnce(jsonResponse({ code: 'FORBIDDEN', error: 'Action blocked.' }, 403));

    render(<RoomClient roomCode="WXYZ" />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /kick maya/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /kick maya/i }));
    await waitFor(() => {
      expect(screen.getByText('Action blocked.')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(screen.queryByText('Action blocked.')).not.toBeInTheDocument();
  });
});
