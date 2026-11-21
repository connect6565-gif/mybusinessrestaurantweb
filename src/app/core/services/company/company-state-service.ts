import { computed, inject, Injectable, signal } from '@angular/core';
import { Company } from '../../../shared/interfaces/company';
import { environment } from '../../environments/environment';
import { Companyservice } from './companyservice';
import { LanguageService } from '../../i18n/languageservice';

// The company profile shared across the app (navbar logo and name). Loaded once;
// call refresh() after the company is saved so a new logo shows straight away.
@Injectable({ providedIn: 'root' })
export class CompanyStateService {
  private readonly companyService = inject(Companyservice);
  private readonly language = inject(LanguageService);

  readonly company = signal<Company | null>(null);
  readonly loaded = signal(false);
  // Bumped on refresh() so the browser does not keep showing a cached old logo
  private readonly version = signal(0);
  private requested = false;

  // The name and address in the UI language (the other language's text when that one is empty)
  readonly name = computed(() => this.pick('companyNameEn', 'companyNameAr', 'companyName'));
  readonly address = computed(() => this.pick('companyAddressEn', 'companyAddressAr', 'companyAddress'));

  private pick(en: keyof Company, ar: keyof Company, both: keyof Company): string {
    const c = this.company();
    if (!c) return '';
    const first = this.language.isRtl() ? c[ar] : c[en];
    const second = this.language.isRtl() ? c[en] : c[ar];
    return String((first || second || c[both]) ?? '').trim();
  }

  readonly logoUrl = computed(() => {
    const path = this.company()?.companyImageUrl;
    if (!path) return null;
    const url = /^https?:\/\//i.test(path)
      ? path
      : `${environment.baseUrl.replace(/\/+$/, '')}/${path.replace(/\\/g, '/').replace(/^\/+/, '')}`;
    const version = this.version();
    return version ? `${url}${url.includes('?') ? '&' : '?'}v=${version}` : url;
  });

  // Loads the company the first time it is needed.
  ensureLoaded(): void {
    if (this.requested) return;
    this.requested = true;
    this.fetch();
  }

  refresh(): void {
    this.requested = true;
    this.version.set(Date.now());
    this.fetch();
  }

  private fetch(): void {
    this.companyService.getCompanyInfo().subscribe({
      next: (company) => {
        this.company.set(company);
        this.loaded.set(true);
      },
      error: (err) => {
        console.error('Failed to load company info', err);
        this.loaded.set(true);
      }
    });
  }
}
