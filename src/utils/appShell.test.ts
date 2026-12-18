import { describe, expect, it } from 'vitest';
import { lockedViewport } from './appShell';

describe('the installed app\'s viewport', () => {
  it('keeps the page\'s own settings and turns zoom off', () => {
    expect(lockedViewport('width=device-width, initial-scale=1.0, viewport-fit=cover')).toBe(
      'width=device-width, initial-scale=1.0, viewport-fit=cover, maximum-scale=1, user-scalable=no',
    );
  });

  it('replaces a zoom setting already there rather than adding a second', () => {
    expect(lockedViewport('width=device-width, user-scalable=yes, maximum-scale=5')).toBe(
      'width=device-width, maximum-scale=1, user-scalable=no',
    );
  });
});
