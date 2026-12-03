import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

describe('validateEnv', () => {
  it('applies defaults when optional environment variables are omitted', () => {
    const parsed = validateEnv({
      DATABASE_URL: 'postgres://admin:password@localhost:5432/keystone',
    });

    expect(parsed).toEqual({
      PORT: 3000,
      DATABASE_URL: 'postgres://admin:password@localhost:5432/keystone',
      ABANDONED_RETRY_WINDOW_MS: 900_000,
      EXPIRY_SWEEP_INTERVAL_MS: 5_000,
      RUN_MIGRATIONS_ON_STARTUP: 'true',
    });
  });

  it('accepts explicit valid overrides', () => {
    const parsed = validateEnv({
      PORT: '4000',
      DATABASE_URL: 'postgres://admin:password@localhost:5432/keystone',
      ABANDONED_RETRY_WINDOW_MS: '60000',
      EXPIRY_SWEEP_INTERVAL_MS: '0',
      RUN_MIGRATIONS_ON_STARTUP: 'false',
    });

    expect(parsed).toEqual({
      PORT: 4000,
      DATABASE_URL: 'postgres://admin:password@localhost:5432/keystone',
      ABANDONED_RETRY_WINDOW_MS: 60_000,
      EXPIRY_SWEEP_INTERVAL_MS: 0,
      RUN_MIGRATIONS_ON_STARTUP: 'false',
    });
  });

  it('throws clear error when required variables are missing or invalid', () => {
    expect(() => validateEnv({})).toThrow('Invalid environment configuration');
    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgres://admin:password@localhost:5432/keystone',
        PORT: '-1',
      }),
    ).toThrow('Invalid environment configuration');
  });
});
