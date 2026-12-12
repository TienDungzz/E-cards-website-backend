export class SessionError extends Error {
  authCode: string;
  authStatus: number;
  constructor(code = 'INVALID_SESSION', status = 401) {
    super('Authentication rejected.');
    this.authCode = code;
    this.authStatus = status;
  }
}
