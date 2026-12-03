/**
 * Walks Drizzle's wrapped error chain to match PostgreSQL SQLSTATE codes.
 * Common codes:
 * - 23505: unique_violation
 * - 23503: foreign_key_violation
 * - 23514: check_violation
 */
export function hasPgErrorCode(error: unknown, code: string): boolean {
  for (
    let current = error as { code?: string; cause?: unknown } | undefined;
    current;
    current = current.cause as { code?: string; cause?: unknown } | undefined
  ) {
    if (current.code === code) {
      return true;
    }
  }
  return false;
}

export const isUniqueViolation = (error: unknown): boolean => hasPgErrorCode(error, '23505');
export const isForeignKeyViolation = (error: unknown): boolean => hasPgErrorCode(error, '23503');
export const isCheckViolation = (error: unknown): boolean => hasPgErrorCode(error, '23514');
