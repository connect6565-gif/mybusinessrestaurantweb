import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Hrservice } from '../../../core/services/hr/hrservice';
import { HrDocumentExpiring, HrEmployeeListItem, HrLookup } from '../../../shared/interfaces/hr';
import { Pager } from '../../../shared/components/pager/pager';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { DepartmentPathsPipe, departmentTreeIds } from '../../../shared/utils/department-paths';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// Human Resources > Employees: every employee, searched and filtered in the page, a page at a time, with Edit and
// Delete beside each; + opens the employee page. Documents expired or expiring within 30 days are listed above.
@Component({
  selector: 'app-hr-employees',
  imports: [ToolbarBack, PricePipe, Pager, SearchSelect, DepartmentPathsPipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './employees.html',
})
export class HrEmployees implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Hrservice);
  private readonly transloco = inject(TranslocoService);

  employees = signal<HrEmployeeListItem[]>([]);
  departments = signal<HrLookup[]>([]);
  expiring = signal<HrDocumentExpiring[]>([]);
  showExpiring = signal(false);
  loading = signal(false);

  search = signal('');
  departmentId = signal<number | null>(null);
  statusId = signal<number | null>(1);

  page = signal(1);
  pageSize = signal(25);

  // Every word typed must be in the code, a name, the civil id, the phone, the department or the job
  readonly filtered = computed(() => {
    const words = this.search().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const id = this.departmentId();
    const inDepartment = id === null ? null : departmentTreeIds(this.departments(), id);   // with the ones under it
    return this.employees().filter(e =>
      (!inDepartment || inDepartment.has(e.departmentId ?? 0)) &&
      (this.statusId() === null || e.statusId === this.statusId()) &&
      words.every(w => `${e.employeeCode} ${e.nameEn ?? ''} ${e.nameAr ?? ''} ${e.civilId ?? ''} ${e.phone ?? ''} ${e.departmentName ?? ''} ${e.jobName ?? ''}`
        .toLowerCase().includes(w)));
  });
  readonly rows = computed(() => this.filtered().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.load();
    this.service.lookups('departments').subscribe({ next: l => this.departments.set(l ?? []), error: () => {} });
    this.service.documentsExpiring(30).subscribe({ next: l => this.expiring.set(l ?? []), error: () => {} });
  }

  load(): void {
    this.loading.set(true);
    this.service.employees().subscribe({
      next: (list) => { this.employees.set(list ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  setFilter(apply: () => void): void {
    apply();
    this.page.set(1);
  }

  async remove(e: HrEmployeeListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.employees.confirmDelete', { name: e.name }), { danger: true }))) return;
    this.service.deleteEmployee(e.employeeId).subscribe({
      next: () => this.load(),
      error: (err) => this.showError(err)
    });
  }

  statusClass(statusId: number): string {
    return statusId === 1 ? 'bg-emerald-100 text-emerald-800' : statusId === 2 ? 'bg-amber-100 text-amber-800' : 'bg-gray-200 text-gray-600';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
