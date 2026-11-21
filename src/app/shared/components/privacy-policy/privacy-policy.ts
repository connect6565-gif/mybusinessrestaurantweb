import { Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CompanyStateService } from '@core/services/company/company-state-service';

// The kind of system this copy of the app is (each solution sets its own): the policy lists the data that system keeps
export type PrivacySystem = 'store' | 'restaurant' | 'clinic' | 'cmms';
const SYSTEM: PrivacySystem = 'restaurant';

// The privacy policy (Arabic), public: /privacy in the back office and in the shop. The company's name, e-mail and
// phone come from Company in the back office. Linked from the navbar, the login pages and the shop footer.
@Component({
  selector: 'app-privacy-policy',
  imports: [RouterLink],
  templateUrl: './privacy-policy.html',
})
export class PrivacyPolicy implements OnInit {
  readonly company = inject(CompanyStateService);
  readonly system = SYSTEM;
  readonly updated = '21 نوفمبر 2026';

  // The Arabic name when there is one
  readonly companyName = computed(() => {
    const c = this.company.company() as Record<string, unknown> | null;
    return ((c?.['companyNameAr'] as string) || this.company.name() || 'المنشأة').trim();
  });
  readonly email = computed(() => ((this.company.company() as Record<string, unknown> | null)?.['companyEmail'] as string) || '');
  readonly phone = computed(() => ((this.company.company() as Record<string, unknown> | null)?.['companyPhone'] as string) || '');

  ngOnInit(): void {
    this.company.ensureLoaded();
  }
}
