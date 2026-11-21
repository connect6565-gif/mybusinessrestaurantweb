import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateChildFn, Router, RouterStateSnapshot } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { TranslocoService } from '@jsverse/transloco';
import { map } from 'rxjs';
import { UserStateService } from '../services/auth/user-state-service';

// Guards every page inside the back office (admin layout):
//   - not signed in            -> login page (?returnUrl= the page asked for: opened after signing in)
//   - a shop customer account (not staff) -> signed out, login page (the shop is a separate app)
//   - route has data.permission the user's roles do not include -> start page, with a message
//     (data.permission may also be a list: any one of them is enough)
// A route without data.permission (the start page) only needs a signed-in staff user.
export const permissionGuard: CanActivateChildFn = (childRoute: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
  const userState = inject(UserStateService);
  const router = inject(Router);
  const toastr = inject(ToastrService);
  const transloco = inject(TranslocoService);

  // Server-side rendering has no login cookie; the browser decides (and the API enforces anyway)
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }

  return userState.ensureSession().pipe(
    map((user) => {
      if (!user) {
        const returnUrl = state.url && state.url !== '/' && state.url !== '/start' ? state.url : null;
        return router.createUrlTree(['/login'], returnUrl ? { queryParams: { returnUrl } } : undefined);
      }
      if (user.isStaff === false) {
        toastr.warning(transloco.translate('auth.messages.staffOnly'));
        userState.clearUser();
        return router.createUrlTree(['/login']);
      }
      const permission = childRoute.data?.['permission'] as string | string[] | undefined;
      const allowed = Array.isArray(permission) ? userState.hasAnyPermission(permission) : userState.hasPermission(permission);
      if (allowed) {
        return true;
      }
      toastr.warning(transloco.translate('messages.noPagePermission'));
      return router.createUrlTree(['/start']);
    })
  );
};
