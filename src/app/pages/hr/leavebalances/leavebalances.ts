import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrLeaveBalance } from '../../../shared/interfaces/hr';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { Pager } from '../../../shared/components/pager/pager';
import { ReportHeader } from '../../../shared/components/ui/report-header/report-header';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
interface BalanceRow {
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  byType: Record<number, HrLeaveBalance>;
}

// Human Resources > Leave balances: every employee (not terminated) and each leave type that keeps a balance, as of a
// date: entitled, taken, pending and what is left. Print: every employee of the search (not only the page shown),
// with the report header (paper only), as the other reports.
@Component({
  selector: 'app-hr-leavebalances',
  imports: [ToolbarBack, DateInput, Pager, ReportHeader, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './leavebalances.html',
})
export class HrLeaveBalances implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  asOf = signal(today());
  search = signal('');
  data = signal<HrLeaveBalance[]>([]);
  loading = signal(false);
  page = signal(1);
  pageSize = signal(25);

  readonly types = computed(() => {
    const seen = new Map<number, string>();
    for (const b of this.data()) if (!seen.has(b.leaveTypeId)) seen.set(b.leaveTypeId, b.typeName ?? '');
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  });

  readonly employeeRows = computed(() => {
    const byEmp = new Map<number, BalanceRow>();
    for (const b of this.data()) {
      let row = byEmp.get(b.employeeId);
      if (!row) {
        row = { employeeId: b.employeeId, employeeCode: b.employeeCode, employeeName: b.employeeName, byType: {} };
        byEmp.set(b.employeeId, row);
      }
      row.byType[b.leaveTypeId] = b;
    }
    const words = this.search().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return [...byEmp.values()].filter(r => words.every(w => `${r.employeeCode} ${r.employeeName ?? ''}`.toLowerCase().includes(w)));
  });
  // While printing: all of them
  printing = signal(false);
  printedAt = signal(new Date());
  readonly rows = computed(() => this.printing()
    ? this.employeeRows()
    : this.employeeRows().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  print(): void {
    this.printedAt.set(new Date());
    this.printing.set(true);
    // Let the page show every row and the new time first; back to the page of rows once the print dialog closes
    setTimeout(() => {
      window.addEventListener('afterprint', () => this.printing.set(false), { once: true });
      window.print();
    });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service.leaveBalances(this.asOf() || null).subscribe({
      next: (list) => { this.data.set(list ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => {
        this.loading.set(false);
        if (err?.status !== 403) this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
