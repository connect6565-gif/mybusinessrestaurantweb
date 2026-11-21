import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Authservice } from '@core/services/auth/authservice';
import { AuthPanel } from '../../shop/auth-panel';

// The link of the reset e-mail (/reset-password?email=&token=): choose a new password, then sign in with it
@Component({
  selector: 'app-resetpassword',
  imports: [ReactiveFormsModule, RouterLink, TranslocoDirective, AuthPanel],
  templateUrl: './resetpassword.html',
})
export class Resetpassword {
  private readonly auth = inject(Authservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly email = this.route.snapshot.queryParamMap.get('email') ?? '';
  private readonly token = this.route.snapshot.queryParamMap.get('token') ?? '';
  readonly linkOk = !!this.email && !!this.token;

  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly showPassword = signal(false);

  // The same rule as Register
  readonly passwordRules = [
    { key: 'length', test: (v: string) => v.length >= 8 },
    { key: 'upper', test: (v: string) => /[A-Z]/.test(v) },
    { key: 'lower', test: (v: string) => /[a-z]/.test(v) },
    { key: 'digit', test: (v: string) => /\d/.test(v) },
    { key: 'symbol', test: (v: string) => /[\W_]/.test(v) },
  ];

  readonly form = new FormGroup({
    password: new FormControl('', [Validators.required, Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/)]),
    rePassword: new FormControl('', [Validators.required]),
  }, { validators: (g: AbstractControl) => g.get('password')?.value === g.get('rePassword')?.value ? null : { mismatch: true } });

  get password(): string {
    return this.form.get('password')?.value ?? '';
  }

  invalid(name: string): boolean {
    const c = this.form.get(name);
    return !!c && c.touched && c.invalid;
  }

  mismatch(): boolean {
    const c = this.form.get('rePassword');
    return !!c?.touched && !!c.value && this.form.hasError('mismatch');
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.auth.resetPassword({ email: this.email, token: this.token, newPassword: this.password }).subscribe({
      next: () => {
        this.saving.set(false);
        this.router.navigate(['/login'], { queryParams: { email: this.email, reset: 1 } });
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(err.error?.message ?? (typeof err.error === 'string' ? err.error : this.transloco.translate('messages.unexpectedError')));
      },
    });
  }
}
