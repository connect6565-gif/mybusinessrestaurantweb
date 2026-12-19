import { computed, inject, Injectable, signal } from '@angular/core';
import { UserProfile } from '../../../shared/interfaces/user-profile';
import { environment } from '../../environments/environment';
import { catchError, finalize, map, Observable, of, shareReplay, tap } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';

@Injectable({
  providedIn: 'root',
})
export class UserStateService {

  private readonly httpClient = inject(HttpClient);
  private baseUrl = `${environment.baseUrl}/api/auth`;
  private readonly router = inject(Router);
  private userSignal = signal<UserProfile | null>(null);
  // Read-only public signals for your components to consume
  public currentUser = computed(() => this.userSignal());
  public isLoggedIn = computed(() => this.userSignal() !== null);

  private readonly permissionSet = computed(() => new Set(this.userSignal()?.permissions ?? []));
  // The profile request in flight, shared by the app start-up check and the route guard
  private pendingSession: Observable<UserProfile | null> | null = null;
  // The till session (browser POS): started for this sign-in / its call in flight
  private tillStarted = false;
  private tillPending: Observable<unknown> | null = null;

  setUser(user: UserProfile): void {
    this.tillStarted = false;
    this.userSignal.set(user);
  }

  // Whether the signed-in user's roles allow the page (the API enforces the same rule). The API's list is the whole
  // rule: an Admin gets every permission of the licensed modules (the subscription), not every page.
  hasPermission(permission: string | null | undefined): boolean {
    if (!permission) return true;
    const user = this.userSignal();
    return !!user && this.permissionSet().has(permission);
  }

  hasAnyPermission(permissions: string[]): boolean {
    return permissions.some(p => this.hasPermission(p));
  }

  // Signs out on the server: the API ends the session (the token stops working at once, also a copy of it) and
  // removes the HttpOnly cookie, which only it can do. The login page opens when the API has answered, so it never
  // finds the old session still there.
  clearUser(): void {
    this.tillStarted = false;
    this.userSignal.set(null);
    this.httpClient.post(`${this.baseUrl}/logout`, {}).pipe(
      catchError((err) => {
        console.warn('Logout request failed', err);
        return of(null);
      })
    ).subscribe(() => this.router.navigate(['/login']));
  }

  // The browser POS opened: the session lasts the whole shift (Jwt:TillExpiresMinutes on the API, 12 hours).
  // Users without the POS page are refused by the API; nothing changes then.
  // Only once per sign-in: switching between the POS pages keeps the till session it already has.
  // The API ends the old session as it issues the new cookie, so a call sent with the old cookie meanwhile would get
  // 401 (signed out): while this call is in flight, apiInterceptor holds the other API calls (tillSessionPending).
  startTillSession(): void {
    if (this.tillStarted || this.tillPending) return;
    const call = this.httpClient.post(`${this.baseUrl}/till-session`, {}).pipe(
      tap(() => this.tillStarted = true),
      catchError(() => of(null)),   // the normal session goes on
      finalize(() => this.tillPending = null),
      shareReplay(1)
    );
    this.tillPending = call;
    call.subscribe();
  }

  // The till-session call in flight (null: none): emits once when it has answered
  tillSessionPending(): Observable<unknown> | null {
    return this.tillPending;
  }

  // Session ended on the server (expired or deactivated): just forget the user locally.
  forgetUser(): void {
    this.tillStarted = false;
    this.userSignal.set(null);
  }

  // The signed-in user, asking the API once if it is not known yet (e.g. after a page reload).
  ensureSession(): Observable<UserProfile | null> {
    const user = this.userSignal();
    if (user) return of(user);

    if (!this.pendingSession) {
      this.pendingSession = this.httpClient.get<UserProfile>(`${this.baseUrl}/profile`).pipe(
        tap((profile) => this.userSignal.set(profile)),
        catchError((err) => {
          console.warn('No active session cookie found:', err.status);
          this.userSignal.set(null);
          return of(null);
        }),
        finalize(() => this.pendingSession = null),
        shareReplay(1)
      );
    }
    return this.pendingSession;
  }

  // Reloads the profile, e.g. after the user's own role or its permissions were changed.
  refreshSession(): Observable<UserProfile | null> {
    return this.httpClient.get<UserProfile>(`${this.baseUrl}/profile`).pipe(
      tap((profile) => this.userSignal.set(profile)),
      catchError(() => of(null))
    );
  }

  checkSession(): Observable<boolean> {
    return this.ensureSession().pipe(
      map((user) => {
        // Signed out: to the login page, except on the public pages (login itself, the privacy policy)
        const path = typeof location !== 'undefined' ? location.pathname : '';
        if (!user && !/\/(login|privacy)\/?$/.test(path)) {
          this.router.navigate(['/login']);
        }
        return user !== null;
      })
    );
  }
}
