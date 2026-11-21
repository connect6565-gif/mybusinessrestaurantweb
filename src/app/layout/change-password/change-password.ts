import { Component, inject, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Authservice } from '../../core/services/auth/authservice';

// The password rules of the API (Program.cs: 8+ characters, a digit, an uppercase letter)
function passwordRules(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value ?? '';
  if (!value) return null;   // "required" reports an empty box
  const errors: ValidationErrors = {};
  if (value.length < 8) errors['minLength'] = true;
  if (!/\d/.test(value)) errors['digit'] = true;
  if (!/[A-Z]/.test(value)) errors['uppercase'] = true;
  return Object.keys(errors).length ? errors : null;
}

// User menu > Change password: the signed-in user sets a new password (the current one is checked).
// The user stays signed in.
@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule, TranslocoDirective],
  templateUrl: './change-password.html',
})
export class ChangePassword {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(Authservice);
  private readonly transloco = inject(TranslocoService);

  readonly closed = output<void>();

  isSaving = signal(false);
  showPasswords = signal(false);
  error = signal('');
  done = signal(false);

  form = this.fb.nonNullable.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, passwordRules]],
    confirmPassword: ['', Validators.required],
  }, {
    validators: (group: AbstractControl): ValidationErrors | null => {
      const n = group.get('newPassword')?.value;
      const c = group.get('confirmPassword')?.value;
      const cur = group.get('currentPassword')?.value;
      const errors: ValidationErrors = {};
      if (c && n !== c) errors['mismatch'] = true;
      if (n && cur && n === cur) errors['same'] = true;
      return Object.keys(errors).length ? errors : null;
    }
  });

  // The rules the new password still misses (shown as a checklist)
  ruleOk(rule: 'minLength' | 'digit' | 'uppercase'): boolean {
    const value = this.form.controls.newPassword.value;
    return !!value && !this.form.controls.newPassword.hasError(rule);
  }

  save(): void {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.isSaving.set(true);
    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.done.set(true);
        this.form.reset();
      },
      error: (err) => {
        this.isSaving.set(false);
        const code = err.error?.code;
        if (code === 'PasswordMismatch') this.error.set(this.transloco.translate('changePassword.errors.wrongCurrent'));
        else if (code === 'SamePassword') this.error.set(this.transloco.translate('changePassword.errors.same'));
        else this.error.set(err.error?.message || this.transloco.translate('messages.unexpectedError'));
      }
    });
  }

  close(): void {
    this.closed.emit();
  }
}
