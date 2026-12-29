import { errorMessage } from '../locales/index.js';

/** An error to show the person using the system. The code lets the website show it in their language. */
export class Problem extends Error {
  constructor(status, code, values = {}) {
    super(errorMessage('en', code, values));
    Object.assign(this, { status, code, values });
  }
}
