import { HttpErrorResponse } from '@angular/common/http';

// The API answers a failed sign-in with plain text (AuthController.Login); the answers the apps know are shown in the
// user's language, anything else (e.g. a deactivated account) as the API wrote it.
//   401 "Invalid username or password"            -> auth.page.invalidCredentials
//   401 "Too many wrong passwords. ..."            -> auth.page.lockedOut (locked for a few minutes)
//   429 (the sign-in rate limit of the address)    -> auth.page.tooManyAttempts
// Returns the translation key, or the API's own text, or null (an unexpected error).
export function signInError(err: HttpErrorResponse): { key: string } | { text: string } | null {
  const message: string | undefined = typeof err.error === 'string' ? err.error : err.error?.message;
  if (err.status === 429) return { key: 'auth.page.tooManyAttempts' };
  if (err.status === 401 && message === 'Invalid username or password') return { key: 'auth.page.invalidCredentials' };
  if (err.status === 401 && message?.startsWith('Too many wrong passwords')) return { key: 'auth.page.lockedOut' };
  return message ? { text: message } : null;
}
