export type ErrorCode = 'not_found' | 'forbidden' | 'stale_version' | 'invalid_state' | 'idempotency_conflict' | 'invalid_input';

const STATUS: Record<ErrorCode, number> = {
  not_found: 404, forbidden: 403, stale_version: 409, invalid_state: 409, idempotency_conflict: 409, invalid_input: 422,
};

const DEFAULT_MESSAGE: Record<ErrorCode, string> = {
  not_found: 'Not found',
  forbidden: 'You do not have permission for this action',
  stale_version: 'This changed since you loaded it. Reload and try again.',
  invalid_state: 'This action is not possible in the current state',
  idempotency_conflict: 'This request key was already used with different details',
  invalid_input: 'Invalid input',
};

export class EngineError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGE[code]);
    this.status = STATUS[code];
  }
  toJSON() {
    // A 404 never says more than "Not found".
    return { error: { status: this.status, code: this.code, message: this.code === 'not_found' ? 'Not found' : this.message } };
  }
}
