import { Problem } from './problem.js';

// Shared checks for anything typed or sent in.

const MAX_QUANTITY = 100_000;
const MAX_AMOUNT = 1e13;

export function text(value, field, { required = true, max = 80 } = {}) {
  const clean = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && !clean) throw new Problem(400, 'required', { field });
  if (clean.length > max) throw new Problem(400, 'tooLong', { field, max });
  return clean;
}

export function count(value) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_QUANTITY) throw new Problem(400, 'quantity', { max: MAX_QUANTITY });
  return value;
}

/** Money in whole hundredths. Nothing given means "not known", which is different from zero. */
export function amount(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!Number.isInteger(value) || value < 0 || value > MAX_AMOUNT) throw new Problem(400, 'amount');
  return value;
}

export function requestKey(value) {
  if (typeof value !== 'string' || !value || value.length > 100) throw new Problem(400, 'requestId');
  return value;
}

/** A calendar day such as 2026-12-29, or null. */
export function day(value) {
  if (value === undefined || value === null || value === '') return null;
  const real = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00:00Z`);
  if (!real || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== value) throw new Problem(400, 'date');
  return value;
}

export function refuseDuplicates(work, code) {
  try {
    return work();
  } catch (error) {
    if (/UNIQUE constraint failed/.test(error.message)) throw new Problem(409, code);
    throw error;
  }
}
