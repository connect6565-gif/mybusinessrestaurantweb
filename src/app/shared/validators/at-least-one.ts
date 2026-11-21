import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

// Form-group validator: at least one of the named controls has a (non-blank) value.
// Used for names that can be entered in English, Arabic or both. Error: { atLeastOne: true }
export function atLeastOne(...controlNames: string[]): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const filled = controlNames.some(name => {
      const value = group.get(name)?.value;
      return typeof value === 'string' ? value.trim() !== '' : value !== null && value !== undefined;
    });
    return filled ? null : { atLeastOne: true };
  };
}
