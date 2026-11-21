import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { SupplierType } from '../../../shared/interfaces/supplier-type';

import { NoticeService } from '../../../core/services/notice/notice-service';
const EMPTY: SupplierType = { supplierTypeId: 0, supplierTypeNameEn: '', supplierTypeNameAr: '' };

// Management > Supplier types: the types the supplier form offers, in English and Arabic.
// Rows are edited in place and saved one by one; a type that suppliers have cannot be deleted.
@Component({
  selector: 'app-suppliertypes',
  imports: [TranslocoDirective],
  templateUrl: './suppliertypes.html',
})
export class Suppliertypes implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Supplierservice);
  private readonly transloco = inject(TranslocoService);

  types = signal<SupplierType[]>([]);
  newType = signal<SupplierType>({ ...EMPTY });
  busy = signal(false);

  ngOnInit(): void {
    this.service.getSupplierTypes().subscribe({ next: (l) => this.types.set(l ?? []), error: (e) => this.showError(e) });
  }

  set(id: number, field: 'supplierTypeNameEn' | 'supplierTypeNameAr', value: string): void {
    this.types.update(list => list.map(t => t.supplierTypeId === id ? { ...t, [field]: value } : t));
  }

  setNew(field: 'supplierTypeNameEn' | 'supplierTypeNameAr', value: string): void {
    this.newType.update(t => ({ ...t, [field]: value }));
  }

  save(t: SupplierType): void {
    if (!(t.supplierTypeNameEn ?? '').trim() && !(t.supplierTypeNameAr ?? '').trim()) {
      this.notice.say(this.transloco.translate('supplierTypes.nameRequired'), 'warning');
      return;
    }
    this.run(this.service.saveSupplierType(t), (list) => {
      this.types.set(list);
      if (!t.supplierTypeId) this.newType.set({ ...EMPTY });
    });
  }

  async remove(t: SupplierType): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('supplierTypes.confirmDelete', { name: t.supplierTypeName }), { danger: true }))) return;
    this.run(this.service.deleteSupplierType(t.supplierTypeId), (list) => this.types.set(list));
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
