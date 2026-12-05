export class SessionError extends Error {
  constructor(code = 'INVALID_SESSION', status = 401) {
    super('Authentication rejected.');
    this.authCode = code;
    this.authStatus = status;
  }
}
