import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

import HomePage from '@/app/page';
import { GiftHintPicker } from '@/components/room/GiftHintPicker';
import { RoomQrCode } from '@/components/room/RoomQrCode';
import { HandoffCard } from '@/components/ui/HandoffCard';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { GIFT_EMOJIS } from '@/lib/content';

describe('Home screen and shared components', () => {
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

  it('links directly to /circle-shuffle and normalizes lowercase join codes to /room/ABCD', async () => {
    const user = userEvent.setup();
    render(<HomePage />);

    expect(screen.getByRole('link', { name: /circle shuffle/i })).toHaveAttribute(
      'href',
      '/circle-shuffle',
    );

    const codeInput = screen.getByLabelText(/room code/i);
    await user.type(codeInput, 'abcd');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).toHaveBeenCalledWith('/room/ABCD');
  });

  it('normalizes space-padded lowercase join codes when typed or pasted into Join Room', async () => {
    const user = userEvent.setup();
    render(<HomePage />);

    const codeInput = screen.getByLabelText(/room code/i);
    await user.type(codeInput, ' abcd ');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).toHaveBeenCalledWith('/room/ABCD');

    pushMock.mockReset();
    await user.clear(codeInput);
    await user.click(codeInput);
    await user.paste(' wxyz ');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).toHaveBeenCalledWith('/room/WXYZ');
  });

  it('validates ambiguous join codes and supports creating a Mystery Box room with hint and session persistence', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          roomCode: 'WXYZ',
          playerId: 'host-1',
          playerSecret: 'secret-1',
          hostPin: '4821',
          state: {
            code: 'WXYZ',
            roomName: 'Winter Swap',
            mode: 'mystery_box',
            phase: 'lobby',
            version: 1,
            hostPin: '4821',
            hostIsPlaying: true,
            me: {
              id: 'host-1',
              name: 'Sam',
              isHost: true,
              isPlaying: true,
              hint: { emoji: '🎁', word: 'Cozy' },
            },
            players: [],
            activePlayerCount: 1,
            minPlayers: 3,
            maxPlayers: 60,
            missingHintNames: [],
            chainSpin: null,
            mysteryBox: null,
            scratchTrade: null,
            handoff: null,
            updatedAt: 1700000000000,
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<HomePage />);

    // Invalid code containing ambiguous '0' or too short should not navigate
    const codeInput = screen.getByLabelText(/room code/i);
    await user.type(codeInput, 'AB01');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/4-character room code/i);

    // Chain Spin selected by default -> GiftHintPicker hidden until switching to Mystery Box Pick
    expect(screen.queryByRole('button', { name: 'Cozy' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mystery box pick/i }));
    expect(screen.getByRole('button', { name: 'Cozy' })).toBeInTheDocument();

    // Toggling MC / Host only hides GiftHintPicker, toggling back reveals it
    await user.click(screen.getByRole('button', { name: /mc \/ host only/i }));
    expect(screen.queryByRole('button', { name: 'Cozy' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /i'm joining the exchange/i }));
    expect(screen.getByRole('button', { name: 'Cozy' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/your name/i), 'Sam');
    await user.type(screen.getByLabelText(/room name/i), 'Winter Swap');
    await user.click(screen.getByRole('button', { name: 'Cozy' }));
    await user.click(screen.getByRole('button', { name: /create room/i }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/rooms',
      expect.objectContaining({
        method: 'POST',
      }),
    );
    expect(JSON.parse(localStorage.getItem('gift-exchange:session:WXYZ') ?? 'null')).toEqual({
      playerId: 'host-1',
      playerSecret: 'secret-1',
    });
    expect(pushMock).toHaveBeenCalledWith('/room/WXYZ');
  });

  it('updates hint via 1-tap preset chips and emoji tiles in GiftHintPicker, and renders SVG QR + Copy Link in RoomQrCode', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <GiftHintPicker
        value={{ emoji: '🎁', word: '' }}
        onChange={onChange}
        error="Pick a 1-word hint."
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Pick a 1-word hint.');
    await user.click(screen.getByRole('button', { name: 'Cozy' }));
    expect(onChange).toHaveBeenCalledWith({ emoji: '🎁', word: 'Cozy' });

    const secondEmoji = GIFT_EMOJIS[1];
    await user.click(screen.getByRole('button', { name: new RegExp(secondEmoji) }));
    expect(onChange).toHaveBeenCalledWith({ emoji: secondEmoji, word: '' });

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const { container } = render(
      <RoomQrCode roomCode="WXYZ" joinUrl="https://example.com/room/WXYZ" />,
    );
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.querySelectorAll('rect').length).toBeGreaterThan(20);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('WXYZ')).toBeInTheDocument();

    const copyBtn = screen.getByRole('button', { name: /copy link/i });
    expect(copyBtn).toBeInTheDocument();
    await user.click(copyBtn);
    expect(writeTextMock).toHaveBeenCalledWith('https://example.com/room/WXYZ');
    expect(screen.getByRole('button', { name: /copied!/i })).toBeInTheDocument();

    // Gracefully handles missing navigator.clipboard without throwing
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    const { container: secondContainer } = render(
      <RoomQrCode roomCode="QWER" joinUrl="https://example.com/room/QWER" />,
    );
    expect(secondContainer.querySelector('svg')).not.toBeNull();
    const copyButtons = screen.getAllByRole('button', { name: /copy link/i });
    await user.click(copyButtons[copyButtons.length - 1]!);
    expect(screen.getByText('QWER')).toBeInTheDocument();
  });

  it('renders two-way handoff card (receiveFrom + giveTo), MC-only state, host Play Again button, and ToastBanner tones', async () => {
    const user = userEvent.setup();
    const onPlayAgain = vi.fn();
    const onDismiss = vi.fn();

    const { rerender } = render(
      <HandoffCard
        handoff={{
          receiveFrom: {
            playerId: 'p2',
            name: 'Maya',
            hint: { emoji: '🍫', word: 'Sweet' },
          },
          giveTo: {
            playerId: 'p3',
            name: 'Alex',
          },
        }}
        isHost={true}
        isPlaying={true}
        onPlayAgain={onPlayAgain}
      />,
    );

    expect(screen.getByText(/you receive.*from/i)).toBeInTheDocument();
    expect(screen.getByText('Maya')).toBeInTheDocument();
    expect(screen.getByText('Sweet')).toBeInTheDocument();
    expect(screen.getByText(/give your gift to/i)).toBeInTheDocument();
    expect(screen.getByText('Alex')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /play again/i }));
    expect(onPlayAgain).toHaveBeenCalledOnce();

    rerender(
      <HandoffCard
        handoff={null}
        isHost={false}
        isPlaying={false}
        onPlayAgain={onPlayAgain}
      />,
    );
    expect(screen.getByText(/mc \/ host only/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /play again/i })).not.toBeInTheDocument();

    const { container: toastContainer } = render(
      <div>
        <ToastBanner message="Room link ready" tone="success" onDismiss={onDismiss} />
        <ToastBanner message="Neutral notice" tone="warning" />
        <ToastBanner message="Info notice" tone="info" />
        <ToastBanner message="Error notice" tone="error" />
      </div>,
    );
    expect(screen.getByText('Room link ready')).toBeInTheDocument();
    expect(screen.getByText('Neutral notice')).toBeInTheDocument();
    expect(toastContainer.querySelector('.bg-forest')).not.toBeNull();
    expect(toastContainer.querySelector('.bg-caution-yellow')).not.toBeNull();
    expect(toastContainer.querySelector('.bg-sky-tint')).not.toBeNull();
    expect(toastContainer.querySelector('.bg-crimson')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('prevents duplicate POSTs on rapid double-submit of Create Room and resets guard on failure', async () => {
    const user = userEvent.setup();
    let resolveFirst!: (value: Response) => void;
    const pendingFirst = new Promise<Response>((res) => {
      resolveFirst = res;
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() => pendingFirst)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            roomCode: 'ABCD',
            playerId: 'p1',
            playerSecret: 'sec1',
            hostPin: '1234',
            state: {
              code: 'ABCD',
              roomName: 'Party',
              mode: 'chain_spin',
              phase: 'lobby',
              version: 1,
              hostPin: '1234',
              hostIsPlaying: true,
              me: { id: 'p1', name: 'Sam', isHost: true, isPlaying: true, hint: null },
              players: [],
              activePlayerCount: 1,
              minPlayers: 3,
              maxPlayers: 60,
              missingHintNames: [],
              chainSpin: null,
              mysteryBox: null,
              scratchTrade: null,
              handoff: null,
              updatedAt: 1700000000000,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<HomePage />);
    await user.type(screen.getByLabelText(/your name/i), 'Sam');

    const createForm = screen.getByRole('button', { name: /create room/i }).closest('form')!;
    fireEvent.submit(createForm);
    fireEvent.submit(createForm);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFirst(new Response(JSON.stringify({ code: 'INTERNAL_ERROR', error: 'Retry' }), { status: 500 }));
    await screen.findByText('Retry');

    await user.click(screen.getByRole('button', { name: /create room/i }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(pushMock).toHaveBeenCalledWith('/room/ABCD');
  });
});
