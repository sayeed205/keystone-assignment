import { describe, expect, it } from 'vitest';
import {
  hasPgErrorCode,
  isCheckViolation,
  isForeignKeyViolation,
  isUniqueViolation,
} from './pg-errors.js';

describe('pg-errors', () => {
  it('detects direct and nested PostgreSQL SQLSTATE error codes', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isForeignKeyViolation({ cause: { code: '23503' } })).toBe(true);
    expect(isCheckViolation({ cause: { cause: { code: '23514' } } })).toBe(true);
  });

  it('returns false for non-matching errors and primitives', () => {
    expect(hasPgErrorCode(undefined, '23505')).toBe(false);
    expect(hasPgErrorCode({ code: '99999', cause: { code: '12345' } }, '23505')).toBe(false);
    expect(isUniqueViolation(new Error('plain error'))).toBe(false);
  });
});
