import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { ProductLookupService } from '../../core/services/product/productlookupservice';
import { UnitTypeItem } from '../../shared/interfaces/product-lookups';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Products > Unit types: the units products are sold and bought in. Piece, Carton and Kilogram are the system units:
// listed, never changed or deleted. The user adds more (Box, Dozen, Litre ...), named in English and Arabic; a unit
// no product uses can be deleted. Rows are edited in place and saved one by one.
@Component({
  selector: 'app-unittypes',
  imports: [ToolbarBack, TranslocoDirective],
  templateUrl: './unittypes.html',
})
export class UnitTypes implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(ProductLookupService);
  private readonly transloco = inject(TranslocoService);

  units = signal<UnitTypeItem[]>([]);
  newUnit = signal<UnitTypeItem>({ unitId: 0, unitNameEn: '', unitNameAr: '' });
  busy = signal(false);

  ngOnInit(): void {
    this.service.unitTypes().subscribe({ next: (l) => this.units.set(l ?? []), error: (e) => this.showError(e) });
  }

  setUnit(id: number, field: 'unitNameEn' | 'unitNameAr', value: string): void {
    this.units.update(list => list.map(u => u.unitId === id ? { ...u, [field]: value } : u));
  }

  setNewUnit(field: 'unitNameEn' | 'unitNameAr', value: string): void {
    this.newUnit.update(u => ({ ...u, [field]: value }));
  }

  save(u: UnitTypeItem): void {
    if (u.isSystem) return;
    if (!(u.unitNameEn ?? '').trim() || !(u.unitNameAr ?? '').trim()) {
      this.notice.say(this.transloco.translate('unitTypes.nameRequired'), 'warning');
      return;
    }
    this.run(this.service.saveUnitType(u), (list) => {
      this.units.set(list);
      if (!u.unitId) this.newUnit.set({ unitId: 0, unitNameEn: '', unitNameAr: '' });
      this.notice.say(this.transloco.translate('unitTypes.saved'), 'success');
    });
  }

  async remove(u: UnitTypeItem): Promise<void> {
    if (u.isSystem || u.products) return;
    if (!(await this.notice.ask(this.transloco.translate('unitTypes.confirmDelete', { name: u.unitName }), { danger: true }))) return;
    this.run(this.service.deleteUnitType(u.unitId), (list) => this.units.set(list));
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
