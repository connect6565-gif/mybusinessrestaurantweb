import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// The sign-in calls of api/auth. The session itself is a server-side session in an HttpOnly cookie that no script
// can read (AuthController, SessionService): who is signed in comes from UserStateService (api/auth/profile), never
// from a token kept in the browser.

export interface ForgotPasswordDto {
  email: string;
  lang?: string;   // the e-mail's language
}

export interface ResetPasswordDto {
  email: string;
  token: string;
  newPassword: string;
}

@Injectable({
  providedIn: 'root',
})
export class Authservice {

  private readonly httpClient = inject(HttpClient);

  sendRegisterForm(data: object): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/Auth/register`, data);
  }

  // The shop's Forgot password: the API e-mails a link to /reset-password (same answer whether the e-mail has an account)
  forgotPassword(data: ForgotPasswordDto): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/Auth/forgot-password`, data);
  }

  // A new password from the e-mailed link; the API signs every session of the account out
  resetPassword(data: ResetPasswordDto): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/Auth/reset-password`, data);
  }

  // Starts a server-side session: the API sets the session cookie and answers { message, user }
  sendLoginForm(data: object): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/Auth/login`, data);
  }

  // The signed-in user changes their own password. 400 { message, code }: code "PasswordMismatch"
  // when the current password is wrong. The user's other sessions (other devices) are signed out.
  changePassword(currentPassword: string, newPassword: string): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/Auth/change-password`, { currentPassword, newPassword });
  }
}
