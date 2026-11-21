import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { CompanyStateService } from '@core/services/company/company-state-service';

// The shop's terms of service, public at /terms in the shop: Arabic (the binding text) and an English translation,
// shown in the UI language with a switch between the two. The company's name, e-mail and phone come from Company in
// the back office. Linked from the shop footer and the register form (with the privacy policy).
@Component({
  selector: 'app-terms-of-service',
  imports: [RouterLink],
  templateUrl: './terms-of-service.html',
})
export class TermsOfService implements OnInit {
  readonly company = inject(CompanyStateService);
  private readonly transloco = inject(TranslocoService);
  readonly updated = '20 نوفمبر 2026';
  readonly updatedEn = '20 November 2026';

  private readonly uiLang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  private readonly chosen = signal<'ar' | 'en' | null>(null);
  // The text shown: the reader's choice, else the UI language
  readonly isAr = computed(() => (this.chosen() ?? (this.uiLang() === 'ar' ? 'ar' : 'en')) === 'ar');

  private readonly row = computed(() => this.company.company() as Record<string, unknown> | null);
  // The Arabic name when there is one (English text: the English name first)
  readonly companyName = computed(() => ((this.row()?.['companyNameAr'] as string) || this.company.name() || 'المنشأة').trim());
  readonly companyNameEn = computed(() => ((this.row()?.['companyNameEn'] as string) || this.company.name() || 'the store').trim());
  readonly email = computed(() => (this.row()?.['companyEmail'] as string) || '');
  readonly phone = computed(() => (this.row()?.['companyPhone'] as string) || '');

  show(lang: 'ar' | 'en'): void {
    this.chosen.set(lang);
  }

  ngOnInit(): void {
    this.company.ensureLoaded();
  }
}
