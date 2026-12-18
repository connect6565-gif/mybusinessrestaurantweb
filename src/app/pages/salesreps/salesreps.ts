import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { SalesInvoiceService, SalesRep } from '../../core/services/sales/salesinvoiceservice';
import { Hrservice } from '../../core/services/hr/hrservice';
import { HrEmployeeOption } from '../../shared/interfaces/hr';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

const EMPTY: SalesRep = { salesRepId: 0, repCode: '', nameEn: '', nameAr: '', phone: '', employeeId: null, isActive: true, invoices: 0 };

// Sales > Sales reps: the people a sales invoice names as its sales rep (api/salesreps). Each rep can be an HR employee
// (the list of employees shows only for users with an HR page). A rep that invoices name is never deleted, only made
// inactive: an inactive rep stays on its invoices but is not offered on new ones.
@Component({
  selector: 'app-salesreps',
  imports: [TranslocoDirective, ToolbarBack],
  templateUrl: './salesreps.html',
})
export class SalesReps implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly hr = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  reps = signal<SalesRep[]>([]);
  newRep = signal<SalesRep>({ ...EMPTY });
  employees = signal<HrEmployeeOption[] | null>(null);   // null: not available to this user (no HR page)
  busy = signal(false);
  showInactive = signal(true);
  readonly shown = computed(() => this.reps().filter(r => this.showInactive() || r.isActive));

  ngOnInit(): void {
    this.service.salesReps().subscribe({ next: (l) => this.reps.set(l ?? []), error: (e) => this.showError(e) });
    this.hr.employeeOptions().subscribe({
      next: (l) => this.employees.set((l ?? []).filter(e => e.statusId === 1)),
      error: () => this.employees.set(null)   // no HR permission or no HR module: the rep is not linked here
    });
  }

  set(id: number, field: keyof SalesRep, value: unknown): void {
    this.reps.update(list => list.map(r => r.salesRepId === id ? { ...r, [field]: value } : r));
  }

  setNew(field: keyof SalesRep, value: unknown): void {
    this.newRep.update(r => ({ ...r, [field]: value }));
  }

  // The employees a rep can be: active ones that are no other rep (and the rep's own)
  employeeChoices(rep: SalesRep): HrEmployeeOption[] {
    const taken = new Set(this.reps().filter(r => r.salesRepId !== rep.salesRepId && r.employeeId).map(r => r.employeeId));
    return (this.employees() ?? []).filter(e => !taken.has(e.employeeId) || e.employeeId === rep.employeeId);
  }

  // Picking an employee fills the empty names and phone from it
  pickEmployee(rep: SalesRep, value: string, isNew: boolean): void {
    const id = Number(value) || null;
    const e = (this.employees() ?? []).find(x => x.employeeId === id);
    const change: Partial<SalesRep> = { employeeId: id };
    if (e) {
      if (!rep.nameEn?.trim()) change.nameEn = e.nameEn ?? '';
      if (!rep.nameAr?.trim()) change.nameAr = e.nameAr ?? '';
    }
    if (isNew) this.newRep.update(r => ({ ...r, ...change }));
    else this.reps.update(list => list.map(r => r.salesRepId === rep.salesRepId ? { ...r, ...change } : r));
  }

  save(rep: SalesRep): void {
    if (!rep.nameEn?.trim() && !rep.nameAr?.trim()) {
      this.notice.say(this.transloco.translate('salesReps.nameRequired'), 'warning');
      return;
    }
    this.run(this.service.saveSalesRep(rep), (list) => {
      this.reps.set(list);
      if (!rep.salesRepId) this.newRep.set({ ...EMPTY });
      this.notice.say(this.transloco.translate('salesReps.saved'), 'success');
    });
  }

  async remove(rep: SalesRep): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('salesReps.confirmDelete', { name: rep.name || rep.nameEn || rep.nameAr }), { danger: true }))) return;
    this.run(this.service.deleteSalesRep(rep.salesRepId), (list) => this.reps.set(list));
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
