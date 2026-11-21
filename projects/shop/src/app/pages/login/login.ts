import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Authservice } from '@core/services/auth/authservice';
import { signInError } from '@core/services/auth/sign-in-errors';
import { UserStateService } from '@core/services/auth/user-state-service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthPanel } from '../../shop/auth-panel';

// Sign in: back to where the customer was sent from (?returnUrl=, e.g. the cart), else the shop.
// A new customer goes to Register, keeping the returnUrl; coming back from Register the email is filled in (?email=).
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, TranslocoDirective, AuthPanel],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {

  private readonly authService = inject(Authservice);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly userStateService = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);

  isLoading = signal(false);
  msgError = signal<string | null>(null);
  isSuccess = signal<string | null>(null);
  showPassword = signal(false);

  readonly returnUrl = this.safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
  readonly registered = this.route.snapshot.queryParamMap.get('registered') === '1';
  readonly passwordReset = this.route.snapshot.queryParamMap.get('reset') === '1';

  // Any password is checked by the API: an older account's password may not follow today's rules
  loginForm: FormGroup = new FormGroup({
    email: new FormControl(this.route.snapshot.queryParamMap.get('email') ?? '', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required]),
  });

  private safeReturnUrl(url: string | null): string | null {
    return url && url.startsWith('/') && !url.startsWith('//') ? url : null;
  }

  invalid(name: string): boolean {
    const c = this.loginForm.get(name);
    return !!c && c.touched && c.invalid;
  }

  submitForm(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }
    this.isLoading.set(true);
    this.msgError.set(null);
    this.authService.sendLoginForm(this.loginForm.value).subscribe({
      next: (res) => {
        if (res.message === 'success') {
          this.userStateService.setUser(res.user);
          this.isSuccess.set(this.transloco.translate('auth.messages.loggedIn'));
          setTimeout(() => this.router.navigateByUrl(this.returnUrl ?? '/home'), 600);
        }
        this.isLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        // Wrong password, locked for a few minutes, too many attempts, deactivated account (signInError)
        const e = signInError(err);
        this.msgError.set(e && 'key' in e ? this.transloco.translate(e.key) : e?.text ?? this.transloco.translate('messages.unexpectedError'));
      }
    });
  }
}
