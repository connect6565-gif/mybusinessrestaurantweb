import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Authservice } from '@core/services/auth/authservice';
import { AuthPanel } from '../../shop/auth-panel';

// Forgot password: the customer's e-mail gets a link to /reset-password. The API answers the same whether the
// e-mail has an account or not, so the page always says "if an account exists, we sent a link".
@Component({
  selector: 'app-forgotpassword',
  imports: [ReactiveFormsModule, RouterLink, TranslocoDirective, AuthPanel],
  templateUrl: './forgotpassword.html',
})
export class Forgotpassword {
  private readonly auth = inject(Authservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);

  readonly email = new FormControl(this.route.snapshot.queryParamMap.get('email') ?? '', [Validators.required, Validators.email]);
  readonly sending = signal(false);
  readonly sentTo = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  send(): void {
    if (this.email.invalid) {
      this.email.markAsTouched();
      return;
    }
    const email = (this.email.value ?? '').trim();
    this.sending.set(true);
    this.error.set(null);
    this.auth.forgotPassword({ email, lang: this.transloco.getActiveLang() }).subscribe({
      next: () => {
        this.sending.set(false);
        this.sentTo.set(email);
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        this.error.set(err.status === 429
          ? this.transloco.translate('auth.forgot.tooMany')
          : (err.error?.message ?? (typeof err.error === 'string' ? err.error : this.transloco.translate('messages.unexpectedError'))));
      },
    });
  }
}
