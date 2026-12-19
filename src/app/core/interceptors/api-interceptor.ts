import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { ToastrService } from 'ngx-toastr';
import { catchError, switchMap, take, throwError } from 'rxjs';
import { LanguageService } from '../i18n/languageservice';
import { UserStateService } from '../services/auth/user-state-service';
import { APP_CHANNEL } from '../app-channel';

// Applied to every request:
//   - sends the auth cookie, Accept-Language so the API can answer in the user's language, and
//     X-App (APP_CHANNEL) so the API uses this app's own session (back office / shop)
//   - 403: the user's roles do not allow this -> tell them (code "terminal": the POS shows why itself)
//   (no X-Pos-Terminal: the browser POS sells as the web POS terminal of its location; only the Flutter POS sends a key)
//   - 401 while signed in (session expired, or the account was deactivated) -> back to login
// The error is always passed on, so the calling page can still react to it.
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const userState = inject(UserStateService);
  const toastr = inject(ToastrService);
  const transloco = inject(TranslocoService);
  const router = inject(Router);

  const secureReq = req.clone({
    withCredentials: true,
    setHeaders: {
      'Accept-Language': inject(LanguageService).current(),
      // The app's own session: the back office and the shop are signed in separately
      'X-App': inject(APP_CHANNEL)
    }
  });

  // The POS is starting its till session: send this call when it has answered, with the new cookie
  // (sent with the old one it would get 401 and sign the user out)
  const tillPending = /\/api\/auth\/till-session/i.test(req.url) ? null : userState.tillSessionPending();

  const send = () => next(secureReq).pipe(
    catchError((err: HttpErrorResponse) => {
      // Sign-in calls report their own 401 (wrong password, no session yet)
      const isAuthCall = /\/api\/auth\//i.test(req.url);

      if (err.status === 403 && err.error?.code === 'terminal') {
        // The web POS is turned off at the location: the POS shows it (PosTerminalGate)
      } else if (err.status === 403) {
        // code "location": a document or stock of a location the user is not assigned to
        // code "license.module": the page's module is not in the subscription
        toastr.error(transloco.translate(err.error?.code === 'location' ? 'messages.locationNotAssigned'
          : err.error?.code === 'license.module' ? 'messages.notSubscribed' : 'messages.noPermission'));
      } else if (err.status === 401 && !isAuthCall && userState.isLoggedIn()) {
        userState.forgetUser();
        toastr.warning(transloco.translate('messages.sessionExpired'));
        router.navigate(['/login']);
      } else if (err.status === 429) {
        // Too many sign-in / password attempts from this address: pages show error.message
        return throwError(() => new HttpErrorResponse({
          error: { ...(typeof err.error === 'object' ? err.error : {}), message: transloco.translate('messages.tooManyAttempts') },
          headers: err.headers, status: err.status, statusText: err.statusText, url: err.url ?? undefined
        }));
      } else if (err.status === 400 && err.error?.code === 'leafLocation') {
        // A document at a location that has sub-locations: pages show error.message, so put it in the user's language
        return throwError(() => new HttpErrorResponse({
          error: { ...err.error, message: transloco.translate('messages.leafLocationOnly') },
          headers: err.headers, status: err.status, statusText: err.statusText, url: err.url ?? undefined
        }));
      }
      return throwError(() => err);
    })
  );

  return tillPending ? tillPending.pipe(take(1), switchMap(() => send())) : send();
};
