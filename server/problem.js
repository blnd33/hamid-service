/** An error whose message is safe and useful to show to the person using the system. */
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
