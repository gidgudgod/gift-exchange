import { useMemo, useSyncExternalStore } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let currentSearch = '';
const listeners = new Set<() => void>();

function setMockSearch(search: string) {
  currentSearch = search;
  for (const listener of listeners) {
    listener();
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

vi.mock('next/navigation', () => ({
  useSearchParams: () => {
    const search = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    return useMemo(() => new URLSearchParams(search), [search]);
  },
}));

import CircleShufflePage from '@/app/circle-shuffle/page';

describe('CircleShufflePage entry routing', () => {
  beforeEach(() => {
    setMockSearch('');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders Home without Back on direct /circle-shuffle entry', () => {
    setMockSearch('');
    render(<CircleShufflePage />);

    expect(screen.getByRole('link', { name: /^home$/i })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: /back/i })).toBeNull();
  });

  it('renders Back to Select Mode alongside Home on /circle-shuffle?from=mode and hides Back after Start Round', async () => {
    const user = userEvent.setup();
    setMockSearch('from=mode');
    render(<CircleShufflePage />);

    expect(screen.getByRole('link', { name: /back/i })).toHaveAttribute(
      'href',
      '/?step=mode&mode=circle_shuffle',
    );
    expect(screen.getByRole('link', { name: /^home$/i })).toHaveAttribute('href', '/');

    await user.click(screen.getByRole('button', { name: /start round/i }));

    expect(screen.queryByRole('link', { name: /back/i })).toBeNull();
    expect(screen.getByRole('link', { name: /^home$/i })).toHaveAttribute('href', '/');
  });
});
