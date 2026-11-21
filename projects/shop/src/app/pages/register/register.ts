import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Authservice } from '@core/services/auth/authservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AuthPanel } from '../../shop/auth-panel';

// Create a shop account (the API makes the customer record with the name and phone). Then Sign in, with the email
// filled in and the returnUrl kept, so the customer carries on where they were.
@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, TranslocoDirective, RouterLink, AuthPanel],
  templateUrl: './register.html',
  styleUrl: './register.css',
})
export class Register {

  private readonly authService = inject(Authservice);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);

  isLoading = signal(false);
  msgError = signal<string | null>(null);
  showPassword = signal(false);

  readonly returnUrl = (() => {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    return url && url.startsWith('/') && !url.startsWith('//') ? url : null;
  })();

  // The same password rule as the API: 8+ characters with a capital, a small letter, a digit and a symbol
  readonly passwordRules = [
    { key: 'length', test: (v: string) => v.length >= 8 },
    { key: 'upper', test: (v: string) => /[A-Z]/.test(v) },
    { key: 'lower', test: (v: string) => /[a-z]/.test(v) },
    { key: 'digit', test: (v: string) => /\d/.test(v) },
    { key: 'symbol', test: (v: string) => /[\W_]/.test(v) },
  ];

  registerForm: FormGroup = new FormGroup({
    userFullName: new FormControl('', [Validators.required, Validators.minLength(3), Validators.maxLength(100)]),
    email: new FormControl('', [Validators.required, Validators.email]),
    phoneNumber: new FormControl('', [Validators.required, Validators.pattern(/^[0-9]{8,15}$/)]),
    password: new FormControl('', [Validators.required, Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/)]),
    rePassword: new FormControl('', [Validators.required]),
    // Optional and unticked: offers and news. Not needed to register, and separate from accepting the terms.
    marketingConsent: new FormControl(false, { nonNullable: true }),
  }, { validators: this.confirmPassword });

  get password(): string {
    return this.registerForm.get('password')?.value ?? '';
  }

  invalid(name: string): boolean {
    const c = this.registerForm.get(name);
    return !!c && c.touched && c.invalid;
  }

  mismatch(): boolean {
    return !!this.registerForm.get('rePassword')?.touched && !!this.registerForm.get('rePassword')?.value && this.registerForm.hasError('mismatch');
  }

  submitForm(): void {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    const v = this.registerForm.value;
    this.isLoading.set(true);
    this.msgError.set(null);
    this.authService.sendRegisterForm({ ...v, phoneNumber: v.phoneNumber, userName: v.email, marketingConsent: v.marketingConsent === true }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (res.message === 'success') {
          this.router.navigate(['/login'], { queryParams: { email: v.email, registered: 1, ...(this.returnUrl ? { returnUrl: this.returnUrl } : {}) } });
        } else {
          this.msgError.set(res.message ?? this.transloco.translate('messages.unexpectedError'));
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        this.msgError.set(typeof err.error === 'string' ? err.error : (err.error?.message ?? this.transloco.translate('messages.unexpectedError')));
      }
    });
  }

  confirmPassword(group: AbstractControl) {
    return group.get('password')?.value === group.get('rePassword')?.value ? null : { mismatch: true };
  }
}
