import { describe, expect, it } from 'vitest';
import {
  buildStepHref,
  CIRCLE_SHUFFLE_ENTRY_HREF,
  MENU_MODES,
  resolveMenuStep,
} from '@/components/home/menu-flow';

describe('menu-flow helpers', () => {
  it('lists all 4 game modes in order 01 through 04 including Circle Shuffle', () => {
    expect(MENU_MODES.map((m) => [m.index, m.id, m.title])).toEqual([
      ['01', 'chain_spin', 'Chain Spin'],
      ['02', 'mystery_box', 'Mystery Box Pick'],
      ['03', 'scratch_trade', 'Scratch & Trade'],
      ['04', 'circle_shuffle', 'Circle Shuffle'],
    ]);
  });

  it('resolves valid and malformed query params safely', () => {
    expect(resolveMenuStep(null, null)).toEqual({ kind: 'welcome' });
    expect(resolveMenuStep('unknown', null)).toEqual({ kind: 'welcome' });
    expect(resolveMenuStep('join', null)).toEqual({ kind: 'join' });
    expect(resolveMenuStep('mode', null)).toEqual({ kind: 'mode', preselectedMode: null });
    expect(resolveMenuStep('mode', 'circle_shuffle')).toEqual({
      kind: 'mode',
      preselectedMode: 'circle_shuffle',
    });
    expect(resolveMenuStep('setup', 'mystery_box')).toEqual({
      kind: 'setup',
      mode: 'mystery_box',
    });
    expect(resolveMenuStep('setup', null)).toEqual({ kind: 'mode', preselectedMode: null });
    expect(resolveMenuStep('setup', 'circle_shuffle')).toEqual({
      kind: 'mode',
      preselectedMode: 'circle_shuffle',
    });
    expect(resolveMenuStep('setup', 'invalid')).toEqual({ kind: 'mode', preselectedMode: null });
  });

  it('builds deterministic step URLs including mode preservation for Back navigation', () => {
    expect(buildStepHref({ kind: 'welcome' })).toBe('/');
    expect(buildStepHref({ kind: 'join' })).toBe('/?step=join');
    expect(buildStepHref({ kind: 'mode', preselectedMode: null })).toBe('/?step=mode');
    expect(buildStepHref({ kind: 'mode', preselectedMode: 'circle_shuffle' })).toBe(
      '/?step=mode&mode=circle_shuffle',
    );
    expect(buildStepHref({ kind: 'setup', mode: 'scratch_trade' })).toBe(
      '/?step=setup&mode=scratch_trade',
    );
    expect(CIRCLE_SHUFFLE_ENTRY_HREF).toBe('/circle-shuffle?from=mode');
  });
});
