import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { ProductLookupService } from '../../core/services/product/productlookupservice';
import { MeasurementUnit, ProductNature } from '../../shared/interfaces/product-lookups';

import { NoticeService } from '../../core/services/notice/notice-service';
// Products > Product natures: the natures the product screen offers (Finished product, Raw material ...;
// the product type is a fixed list; the countries have their own page,
// Administration > Countries).
// Rows are edited in place and saved one by one; a row used by products cannot be deleted.
@Component({
  selector: 'app-productlookups',
  imports: [TranslocoDirective],
  templateUrl: './productlookups.html',
})
export class Productlookups implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(ProductLookupService);
  private readonly transloco = inject(TranslocoService);

  measurementUnits = signal<MeasurementUnit[]>([]);
  newMeasurementUnit = signal<MeasurementUnit>(this.emptyMeasurementUnit());
  productNatures = signal<ProductNature[]>([]);
  newType = signal<ProductNature>({ productNatureId: 0, productNatureNameAr: '', productNatureNameEn: '' });
  busy = signal(false);


  ngOnInit(): void {
    this.service.measurementUnits().subscribe({ next: (l) => this.measurementUnits.set(l ?? []), error: (e) => this.showError(e) });
    this.service.productNatures().subscribe({ next: (l) => this.productNatures.set(l ?? []), error: (e) => this.showError(e) });
  }

  // ---- Measurement units (what one piece of a product holds: Liter, ml, kg, g ...) ----
  private emptyMeasurementUnit(): MeasurementUnit { return { measurementUnitId: 0, unitNameEn: '', unitNameAr: '', symbol: '', sortOrder: null }; }

  setMeasurementUnit(id: number, field: 'unitNameEn' | 'unitNameAr' | 'symbol' | 'sortOrder', value: string): void {
    const v = field === 'sortOrder' ? (value === '' ? null : Number(value)) : value;
    if (!id) { this.newMeasurementUnit.update(u => ({ ...u, [field]: v })); return; }
    this.measurementUnits.update(list => list.map(u => u.measurementUnitId === id ? { ...u, [field]: v } : u));
  }

  saveMeasurementUnit(u: MeasurementUnit): void {
    this.run(this.service.saveMeasurementUnit(u), (list) => {
      this.measurementUnits.set(list);
      if (!u.measurementUnitId) this.newMeasurementUnit.set(this.emptyMeasurementUnit());
    });
  }

  async deleteMeasurementUnit(u: MeasurementUnit): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('lookups.confirmDelete', { name: u.unitName }), { danger: true }))) return;
    this.run(this.service.deleteMeasurementUnit(u.measurementUnitId), (list) => this.measurementUnits.set(list));
  }

  // ---- Product types ----
  setType(id: number, field: 'productNatureNameAr' | 'productNatureNameEn', value: string): void {
    this.productNatures.update(list => list.map(t => t.productNatureId === id ? { ...t, [field]: value } : t));
  }

  setNewType(field: 'productNatureNameAr' | 'productNatureNameEn', value: string): void {
    this.newType.update(t => ({ ...t, [field]: value }));
  }

  saveType(t: ProductNature): void {
    this.run(this.service.saveProductNature(t), (list) => {
      this.productNatures.set(list);
      if (!t.productNatureId) this.newType.set({ productNatureId: 0, productNatureNameAr: '', productNatureNameEn: '' });
    });
  }

  async deleteType(t: ProductNature): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('lookups.confirmDelete', { name: t.productNatureName }), { danger: true }))) return;
    this.run(this.service.deleteProductNature(t.productNatureId), (list) => this.productNatures.set(list));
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
