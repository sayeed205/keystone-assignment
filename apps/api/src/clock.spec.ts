import { describe, expect, it } from 'vitest';
import { systemClock } from './clock.js';

describe('systemClock', () => {
  it('returns current Date instance', () => {
    const now = systemClock.now();
    expect(now).toBeInstanceOf(Date);
  });
});
