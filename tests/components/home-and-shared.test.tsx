import { useMemo, useSyncExternalStore } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let currentSearch = '';
let historyStack = ['/'];
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function syncSearchFromUrl(url: string) {
  const queryIndex = url.indexOf('?');
  currentSearch = queryIndex >= 0 ? url.slice(queryIndex + 1) : '';
  notifyListeners();
}

function setMockPath(url: string) {
  historyStack = [url];
  syncSearchFromUrl(url);
}

function mockBrowserBack() {
  if (historyStack.length > 1) {
    historyStack.pop();
    const target = historyStack[historyStack.length - 1] ?? '/';
    if (target === '/' || target.startsWith('/?')) {
      syncSearchFromUrl(target);
    }
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return currentSearch;
}

const pushMock = vi.fn((url: string) => {
  historyStack.push(url);
  if (url === '/' || url.startsWith('/?')) {
    syncSearchFromUrl(url);
  }
});

const replaceMock = vi.fn((url: string) => {
  historyStack[historyStack.length - 1] = url;
  if (url === '/' || url.startsWith('/?')) {
    syncSearchFromUrl(url);
  }
});

vi.mock('next/link', () => ({
  default: ({
    href,
    onClick,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
        pushMock(href);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
    prefetch: vi.fn(),
  }),
  useSearchParams: () => {
    const search = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    return useMemo(() => new URLSearchParams(search), [search]);
  },
}));

import HomePage from '@/app/page';
import { GiftHintPicker } from '@/components/room/GiftHintPicker';
import { RoomQrCode } from '@/components/room/RoomQrCode';
import { HandoffCard } from '@/components/ui/HandoffCard';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { GIFT_EMOJIS } from '@/lib/content';

describe('Home screen and shared components', () => {
  beforeEach(() => {
    pushMock.mockClear();
    replaceMock.mockClear();
    pushMock.mockImplementation((url: string) => {
      historyStack.push(url);
      if (url === '/' || url.startsWith('/?')) {
        syncSearchFromUrl(url);
      }
    });
    replaceMock.mockImplementation((url: string) => {
      historyStack[historyStack.length - 1] = url;
      if (url === '/' || url.startsWith('/?')) {
        syncSearchFromUrl(url);
      }
    });
    setMockPath('/');
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('starts on Step 1 Welcome with Continue disabled, handles Join validation/edit recovery, and supports Back', async () => {
    const user = userEvent.setup();
    render(<HomePage />);

    const continueBtn = screen.getByRole('button', { name: /continue/i });
    expect(continueBtn).toBeDisabled();

    const hostBtn = screen.getByRole('button', { name: /host \/ start a game/i });
    const joinCardBtn = screen.getByRole('button', { name: /join a room/i });
    expect(hostBtn).toHaveAttribute('aria-pressed', 'false');
    expect(joinCardBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(joinCardBtn);
    expect(joinCardBtn).toHaveAttribute('aria-pressed', 'true');
    expect(continueBtn).toBeEnabled();

    await user.click(continueBtn);
    expect(pushMock).toHaveBeenCalledWith('/?step=join');

    const codeInput = screen.getByLabelText(/room code/i);
    await user.type(codeInput, 'AB01');
    const joinSubmitBtn = screen.getByRole('button', { name: /join room/i });
    await user.click(joinSubmitBtn);
    expect(pushMock).not.toHaveBeenCalledWith('/room/AB01');
    expect(screen.getByRole('alert')).toHaveTextContent(/4-character room code/i);

    await user.type(codeInput, '{Backspace}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /join room/i })).toBeEnabled();

    await user.clear(codeInput);
    await user.type(codeInput, ' abcd ');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).toHaveBeenCalledWith('/room/ABCD');

    pushMock.mockClear();
    await user.clear(codeInput);
    await user.click(codeInput);
    await user.paste(' wxyz ');
    await user.click(screen.getByRole('button', { name: /join room/i }));
    expect(pushMock).toHaveBeenCalledWith('/room/WXYZ');

    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(pushMock).toHaveBeenCalledWith('/');
    expect(screen.getByRole('button', { name: /host \/ start a game/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(pushMock).toHaveBeenCalledWith('/?step=join');
    expect(screen.getByLabelText(/room code/i)).toHaveValue(' WXYZ ');
  });

  it('walks Host step flow across all 4 modes, preserves setup state on Back, and creates a Mystery Box room', async () => {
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

    await user.click(screen.getByRole('button', { name: /host \/ start a game/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(pushMock).toHaveBeenCalledWith('/?step=mode');

    expect(screen.getByRole('button', { name: /chain spin/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /mystery box pick/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /scratch & trade/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /circle shuffle/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();

    const mysteryBoxBtn = screen.getByRole('button', { name: /mystery box pick/i });
    await user.click(mysteryBoxBtn);
    expect(replaceMock).toHaveBeenCalledWith('/?step=mode&mode=mystery_box', { scroll: false });
    expect(mysteryBoxBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(pushMock).toHaveBeenCalledWith('/?step=setup&mode=mystery_box');

    expect(screen.getByRole('button', { name: 'Cozy' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /mc \/ host only/i }));
    expect(screen.queryByRole('button', { name: 'Cozy' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /i'm joining the exchange/i }));
    expect(screen.getByRole('button', { name: 'Cozy' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/your name/i), 'Sam');
    await user.type(screen.getByLabelText(/room name/i), 'Winter Swap');
    await user.click(screen.getByRole('button', { name: 'Cozy' }));
    expect(screen.getByRole('button', { name: 'Cozy' })).toHaveAttribute('aria-pressed', 'true');

    // Browser Back from Setup preserves Mystery Box selection on Select Mode
    act(() => {
      mockBrowserBack();
    });
    expect(screen.getByRole('button', { name: /mystery box pick/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByLabelText(/your name/i)).toHaveValue('Sam');
    expect(screen.getByLabelText(/room name/i)).toHaveValue('Winter Swap');
    expect(screen.getByRole('button', { name: 'Cozy' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(pushMock).toHaveBeenCalledWith('/?step=mode&mode=mystery_box');
    expect(screen.getByRole('button', { name: /mystery box pick/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByLabelText(/your name/i)).toHaveValue('Sam');
    expect(screen.getByLabelText(/room name/i)).toHaveValue('Winter Swap');
    expect(screen.getByRole('button', { name: 'Cozy' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /create room/i }));

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/rooms',
      expect.objectContaining({
        method: 'POST',
      }),
    );
    const [, requestInit] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(requestInit?.body))).toEqual({
      hostName: 'Sam',
      roomName: 'Winter Swap',
      mode: 'mystery_box',
      hostIsPlaying: true,
      hostHint: { emoji: '🎁', word: 'Cozy' },
    });
    expect(JSON.parse(localStorage.getItem('gift-exchange:session:WXYZ') ?? 'null')).toEqual({
      playerId: 'host-1',
      playerSecret: 'secret-1',
    });
    expect(pushMock).toHaveBeenCalledWith('/room/WXYZ');
  });

  it('launches Circle Shuffle from Select Mode, restores selection on browser Back, and clears mode on re-entry without stale flash', async () => {
    const user = userEvent.setup();

    render(<HomePage />);
    await user.click(screen.getByRole('button', { name: /host \/ start a game/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(pushMock).toHaveBeenCalledWith('/?step=mode');

    await user.click(screen.getByRole('button', { name: /circle shuffle/i }));
    expect(replaceMock).toHaveBeenCalledWith('/?step=mode&mode=circle_shuffle', { scroll: false });
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(pushMock).toHaveBeenCalledWith('/circle-shuffle?from=mode');

    act(() => {
      mockBrowserBack();
    });
    expect(screen.getByRole('button', { name: /circle shuffle/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();

    // Also verify re-entry resets mode immediately even if an async replace hadn't updated searchParams before leaving
    replaceMock.mockImplementationOnce(() => {});
    await user.click(screen.getByRole('button', { name: /mystery box pick/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(pushMock).toHaveBeenCalledWith('/?step=setup&mode=mystery_box');

    await user.click(screen.getByRole('link', { name: /gift exchange/i }));
    expect(pushMock).toHaveBeenCalledWith('/');

    await user.click(screen.getByRole('button', { name: /host \/ start a game/i }));
    await user.click(screen.getByRole('button', { name: /continue/i }));

    expect(screen.getByRole('button', { name: /chain spin/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /mystery box pick/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /scratch & trade/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /circle shuffle/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();
  });

  it('launches Circle Shuffle from Select Mode and safely falls back on malformed query params', async () => {
    const user = userEvent.setup();

    setMockPath('/?step=mode&mode=circle_shuffle');
    render(<HomePage />);
    expect(screen.getByRole('button', { name: /circle shuffle/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const continueBtn = screen.getByRole('button', { name: /continue/i });
    expect(continueBtn).toBeEnabled();
    await user.click(continueBtn);
    expect(pushMock).toHaveBeenCalledWith('/circle-shuffle?from=mode');

    cleanup();
    setMockPath('/?step=bogus');
    render(<HomePage />);
    expect(screen.getByRole('button', { name: /host \/ start a game/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();

    cleanup();
    setMockPath('/?step=setup&mode=circle_shuffle');
    render(<HomePage />);
    expect(screen.getByRole('button', { name: /circle shuffle/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();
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

    setMockPath('/?step=setup&mode=chain_spin');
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
