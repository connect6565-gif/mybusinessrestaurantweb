import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { UserStateService } from '@core/services/auth/user-state-service';

// Cart and checkout need a signed-in account (any account: customers, and staff who shop);
// otherwise to the sign-in page, coming back here afterwards.
export const customerGuard: CanActivateFn = (_route, state) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
  const router = inject(Router);
  return inject(UserStateService).ensureSession().pipe(
    map(user => user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }))
  );
};
