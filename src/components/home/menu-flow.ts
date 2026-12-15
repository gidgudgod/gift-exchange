import { ROOM_MODE_LIST, type RoomModeMeta } from '@/components/room/mode-meta';
import type { RoomMode } from '@/lib/types';

export type MenuIntent = 'host' | 'join';

export type GameModeChoice = RoomMode | 'circle_shuffle';

export type MenuStep =
  | { kind: 'welcome' }
  | { kind: 'join' }
  | { kind: 'mode'; preselectedMode: GameModeChoice | null }
  | { kind: 'setup'; mode: RoomMode };

export interface MenuModeOption {
  id: GameModeChoice;
  index: string;
  title: string;
  summary: string;
  requirement: string;
  chapterClass: string;
  badge: string;
}

export const CIRCLE_SHUFFLE_ENTRY_HREF = '/circle-shuffle?from=mode';

const ROOM_MODE_IDS = new Set<string>(ROOM_MODE_LIST.map((mode) => mode.id));

function toRoomMenuModeOption(meta: RoomModeMeta): MenuModeOption {
  return {
    id: meta.id,
    index: meta.index,
    title: meta.title,
    summary: meta.summary,
    requirement: meta.requirement,
    chapterClass: meta.chapterClass,
    badge: 'Multiplayer Room',
  };
}

export const MENU_MODES: readonly MenuModeOption[] = [
  ...ROOM_MODE_LIST.map(toRoomMenuModeOption),
  {
    id: 'circle_shuffle',
    index: '04',
    title: 'Circle Shuffle',
    summary:
      'Play right now on one phone. Pass gifts to live prompts until the mystery buzzer hits.',
    requirement: 'Any group size · 1 phone · No room needed',
    chapterClass: 'bg-crimson text-ink',
    badge: 'Instant 1-Phone',
  },
];

/** Returns true when the value matches one of the multiplayer room modes. */
export function isRoomMode(value: string | null | undefined): value is RoomMode {
  return typeof value === 'string' && ROOM_MODE_IDS.has(value);
}

/** Returns true when the value matches any supported game mode in the main menu catalog. */
export function isGameModeChoice(
  value: string | null | undefined,
): value is GameModeChoice {
  return value === 'circle_shuffle' || isRoomMode(value);
}

/** Resolves URL search parameters into a safe, typed menu step state. */
export function resolveMenuStep(
  stepParam: string | null,
  modeParam: string | null,
): MenuStep {
  if (stepParam === 'join') {
    return { kind: 'join' };
  }

  if (stepParam === 'mode') {
    return {
      kind: 'mode',
      preselectedMode: isGameModeChoice(modeParam) ? modeParam : null,
    };
  }

  if (stepParam === 'setup') {
    if (isRoomMode(modeParam)) {
      return { kind: 'setup', mode: modeParam };
    }
    return {
      kind: 'mode',
      preselectedMode: isGameModeChoice(modeParam) ? modeParam : null,
    };
  }

  return { kind: 'welcome' };
}

/** Builds a deterministic internal href for a menu step, preserving mode selection when present. */
export function buildStepHref(target: MenuStep): string {
  switch (target.kind) {
    case 'welcome':
      return '/';
    case 'join':
      return '/?step=join';
    case 'mode':
      return target.preselectedMode
        ? `/?step=mode&mode=${target.preselectedMode}`
        : '/?step=mode';
    case 'setup':
      return `/?step=setup&mode=${target.mode}`;
  }
}
