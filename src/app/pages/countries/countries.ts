import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { ProductLookupService } from '../../core/services/product/productlookupservice';
import { Country } from '../../shared/interfaces/product-lookups';

import { NoticeService } from '../../core/services/notice/notice-service';
// Administration > Countries: the countries of origin the product screen offers (code, English / Arabic name).
// Rows are edited in place and saved one by one; a country used by products cannot be deleted.
@Component({
  selector: 'app-countries',
  imports: [TranslocoDirective],
  templateUrl: './countries.html',
})
export class Countries implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(ProductLookupService);
  private readonly transloco = inject(TranslocoService);

  countries = signal<Country[]>([]);
  countrySearch = signal('');
  newCountry = signal<Country>({ countryId: 0, countryCode: '', countryNameAr: '', countryNameEn: '' });
  busy = signal(false);

  readonly visibleCountries = computed(() => {
    const q = this.countrySearch().trim().toLowerCase();
    if (!q) return this.countries();
    return this.countries().filter(c =>
      [c.countryCode, c.countryNameEn, c.countryNameAr].some(v => (v ?? '').toLowerCase().includes(q)));
  });

  ngOnInit(): void {
    this.service.countries().subscribe({ next: (l) => this.countries.set(l ?? []), error: (e) => this.showError(e) });
  }

  setCountry(id: number, field: 'countryCode' | 'countryNameAr' | 'countryNameEn', value: string): void {
    this.countries.update(list => list.map(c => c.countryId === id ? { ...c, [field]: value } : c));
  }

  setNewCountry(field: 'countryCode' | 'countryNameAr' | 'countryNameEn', value: string): void {
    this.newCountry.update(c => ({ ...c, [field]: value }));
  }

  saveCountry(c: Country): void {
    this.run(this.service.saveCountry({ ...c, countryCode: (c.countryCode ?? '').trim().toUpperCase() }), (list) => {
      this.countries.set(list);
      if (!c.countryId) this.newCountry.set({ countryId: 0, countryCode: '', countryNameAr: '', countryNameEn: '' });
    });
  }

  async deleteCountry(c: Country): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('lookups.confirmDelete', { name: c.countryName || c.countryCode }), { danger: true }))) return;
    this.run(this.service.deleteCountry(c.countryId), (list) => this.countries.set(list));
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    request.subscribe({
      next: (result) => { this.busy.set(false); done(result); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
