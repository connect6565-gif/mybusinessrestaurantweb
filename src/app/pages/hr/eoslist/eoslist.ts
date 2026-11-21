import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrEos } from '../../../shared/interfaces/hr';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// Human Resources > End of service: the settlements, a page at a time, with open / approve / cancel beside each.
@Component({
  selector: 'app-hr-eoslist',
  imports: [ToolbarBack, PricePipe, Pager, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './eoslist.html',
})
export class HrEosList implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  statusId = signal<number | null>(null);
  list = signal<HrEos[]>([]);
  loading = signal(false);
  busyId = signal<number | null>(null);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.service.eosList(this.statusId()).subscribe({
      next: (l) => { this.list.set(l ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  async approve(e: HrEos): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.eos.confirmApprove', { name: e.employeeName, total: e.totalAmount })))) return;
    this.run(e, this.service.approveEos(e.endOfServiceId));
  }

  async cancel(e: HrEos): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.eos.confirmCancel', { name: e.employeeName }), { danger: true }))) return;
    this.run(e, this.service.cancelEos(e.endOfServiceId));
  }

  private run(e: HrEos, request: Observable<HrEos>): void {
    this.busyId.set(e.endOfServiceId);
    request.subscribe({
      next: (r) => { this.busyId.set(null); this.list.update(l => l.map(x => x.endOfServiceId === r.endOfServiceId ? r : x)); },
      error: (err) => { this.busyId.set(null); this.showError(err); }
    });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
