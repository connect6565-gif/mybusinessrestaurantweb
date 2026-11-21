import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { CompanyStateService } from '@core/services/company/company-state-service';

// The side of the sign-in and register pages: the shop's name and why to have an account (hidden on phones)
@Component({
  selector: 'app-auth-panel',
  imports: [TranslocoDirective],
  template: `
<ng-container *transloco="let t">
<div class="h-full bg-gradient-to-br from-indigo-600 to-indigo-800 text-white p-8 lg:p-10 flex flex-col">
    <p class="text-2xl font-extrabold">{{ company.name() || t('nav.home') }}</p>
    <p class="mt-2 text-indigo-100">{{ t('auth.panel.subtitle') }}</p>
    <ul class="mt-8 space-y-5">
        @for (b of benefits; track b.key) {
        <li class="flex items-start gap-3">
            <span class="w-10 h-10 shrink-0 rounded-xl bg-white/15 flex items-center justify-center"><i class="fa-solid {{ b.icon }}"></i></span>
            <span>
                <span class="block font-semibold">{{ t('auth.panel.' + b.key + 'Title') }}</span>
                <span class="block text-sm text-indigo-100">{{ t('auth.panel.' + b.key + 'Text') }}</span>
            </span>
        </li>
        }
    </ul>
    <p class="mt-auto pt-8 text-xs text-indigo-200"><i class="fa-solid fa-shield-halved me-1.5"></i>{{ t('shop.home.secureText') }}</p>
</div>
</ng-container>
`,
})
export class AuthPanel {
  readonly company = inject(CompanyStateService);
  readonly benefits = [
    { key: 'orders', icon: 'fa-box' },
    { key: 'fast', icon: 'fa-bolt' },
    { key: 'offers', icon: 'fa-tag' },
  ];
}
