/**
 * A request turned down for what the caller sent, not for anything that broke here: a sign-in
 * callback opened without the provider's code, say. A page whose loader throws one is answered
 * with its status where any other error is a 500, so the request log does not count it as a
 * server error.
 */
export class Refused extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "Refused";
    this.status = status;
  }
}
