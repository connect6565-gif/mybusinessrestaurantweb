import { afterNextRender, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Authservice } from '../../../core/services/auth/authservice';
import { signInError } from '../../../core/services/auth/sign-in-errors';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { CompanyStateService } from '../../../core/services/company/company-state-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

// The back office's sign-in page: the company's brand panel beside the form (the form alone on small screens),
// its own language switch (no navbar). One message for a failed sign-in, field messages once a field was left,
// a Caps Lock warning, and the page the user asked for after signing in (?returnUrl= from the guard).
// Staff accounts only; a forgotten password is reset by an administrator (Users screen).
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, TranslocoDirective, NgTemplateOutlet, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly authService = inject(Authservice);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly userStateService = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  readonly company = inject(CompanyStateService);
  readonly language = inject(LanguageService);

  readonly appName = 'MyBusiness';
  readonly year = new Date().getFullYear();
  readonly failedLogo = signal<string | null>(null);
  readonly initial = computed(() => (this.company.name() || this.appName).trim().charAt(0).toUpperCase());

  isLoading = signal(false);
  showPassword = signal(false);   // the eye on the password box
  capsLock = signal(false);
  shake = signal(false);
  msgError = signal<string | null>(null);
  isSuccess = signal<string | null>(null);

  private readonly emailInput = viewChild<ElementRef<HTMLInputElement>>('emailInput');

  // The password is only required here: the server checks it (the strength rule is for new passwords)
  loginForm: FormGroup = new FormGroup({
    email: new FormControl(null, [Validators.required, Validators.email]),
    password: new FormControl(null, [Validators.required]),
  });

  constructor() {
    this.company.ensureLoaded();
    // Ready to type
    afterNextRender(() => this.emailInput()?.nativeElement.focus());
  }

  checkCapsLock(event: KeyboardEvent): void {
    if (typeof event.getModifierState === 'function') this.capsLock.set(event.getModifierState('CapsLock'));
  }

  submitForm(): void {
    if (this.isLoading() || this.isSuccess()) return;
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      this.shakeForm();
      return;
    }
    this.isLoading.set(true);
    this.msgError.set(null);
    this.loginForm.disable({ emitEvent: false });
    this.authService.sendLoginForm(this.loginForm.getRawValue()).subscribe({
      next: (res) => {
        if (res.message === 'success') {
          // The back office is for staff; a shop customer's session is closed again at once
          if (res.user?.isStaff === false) {
            this.userStateService.clearUser();   // signs out on the server (the cookie) and stays here
            this.fail(this.transloco.translate('auth.messages.staffOnly'));
            return;
          }
          this.userStateService.setUser(res.user);
          this.isSuccess.set(this.transloco.translate('auth.messages.loggedIn'));
          this.isLoading.set(false);
          setTimeout(() => this.router.navigateByUrl(this.returnUrl()), 400);
          return;
        }
        this.fail(this.transloco.translate('messages.unexpectedError'));
      },
      error: (err: HttpErrorResponse) => {
        // Wrong password, locked for a few minutes, too many attempts, deactivated account (signInError)
        const e = signInError(err);
        this.fail(e && 'key' in e ? this.transloco.translate(e.key) : e?.text || this.transloco.translate('messages.unexpectedError'));
      }
    });
  }

  // The page the guard sent the user here from; the start page otherwise (never back to the login page)
  private returnUrl(): string {
    const url = this.route.snapshot.queryParamMap.get('returnUrl') ?? '';
    return url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/login') ? url : '/start';
  }

  private fail(message: string): void {
    this.isLoading.set(false);
    this.loginForm.enable({ emitEvent: false });
    this.msgError.set(message);
    this.shakeForm();
  }

  private shakeForm(): void {
    this.shake.set(false);
    setTimeout(() => {
      this.shake.set(true);
      setTimeout(() => this.shake.set(false), 450);
    });
  }
}
