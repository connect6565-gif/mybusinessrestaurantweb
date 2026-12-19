import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Costcenterservice } from '../../../core/services/finance/costcenterservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { Costcenter, CostCenterStatus } from '../../../shared/interfaces/costcenter';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showFormProblems } from '@shared/utils/form-problems';
// Accounting > Cost Centers: the list (search by number or name) and the add / edit form on one screen.
// Inactive cost centers stay on old vouchers but are not offered on new ones; one used on a
// voucher cannot be deleted (the API refuses), only made inactive.
@Component({
  selector: 'app-costcenter',
  imports: [ToolbarBack, CommonModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './costcenter.html',
})
export class Costcenterpage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Costcenterservice);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  costCenters = signal<Costcenter[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);
  search = signal('');
  showInactive = signal(true);

  // null = adding a new one
  editingId = signal<number | null>(null);

  form = this.fb.nonNullable.group({
    costCenterNameEn: ['', [Validators.required, Validators.maxLength(250)]],
    costCenterNameAr: ['', [Validators.required, Validators.maxLength(250)]],
    active: [true],
  });

  readonly filtered = computed(() => {
    const term = this.search().trim().toLowerCase();
    return this.costCenters().filter(c =>
      (this.showInactive() || this.isActive(c)) &&
      (!term ||
        String(c.costCenterId) === term ||
        (c.costCenterNameEn ?? '').toLowerCase().includes(term) ||
        (c.costCenterNameAr ?? '').toLowerCase().includes(term)));
  });

  readonly activeCount = computed(() => this.costCenters().filter(c => this.isActive(c)).length);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.service.getAll().subscribe({
      next: (list) => {
        this.isLoading.set(false);
        this.costCenters.set(list);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      }
    });
  }

  isActive(c: Costcenter): boolean {
    return c.costCenterStatusId !== CostCenterStatus.Inactive;
  }

  // The name in the user's language, the other one when it is empty
  name(c: Costcenter): string {
    return this.language.current() === 'ar'
      ? (c.costCenterNameAr || c.costCenterNameEn)
      : (c.costCenterNameEn || c.costCenterNameAr);
  }

  newCostCenter(): void {
    this.editingId.set(null);
    this.form.reset({ costCenterNameEn: '', costCenterNameAr: '', active: true });
  }

  edit(c: Costcenter): void {
    this.editingId.set(c.costCenterId);
    this.form.reset({
      costCenterNameEn: c.costCenterNameEn ?? '',
      costCenterNameAr: c.costCenterNameAr ?? '',
      active: this.isActive(c),
    });
  }

  save(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      showFormProblems(this.notice, this.transloco, this.form);   // names each missing / wrong field
      return;
    }
    const v = this.form.getRawValue();
    const body = {
      costCenterNameEn: v.costCenterNameEn.trim(),
      costCenterNameAr: v.costCenterNameAr.trim(),
      costCenterStatusId: v.active ? CostCenterStatus.Active : CostCenterStatus.Inactive,
    };
    const id = this.editingId();
    const request = id === null
      ? this.service.insert(body)
      : this.service.update(id, { costCenterId: id, ...body });

    this.isSaving.set(true);
    request.subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.load();
        this.newCostCenter();
        this.notice.say(this.transloco.translate('costCenter.messages.saved', { name: this.name(saved) }), 'success');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  // Active <-> inactive without opening the form
  toggleActive(c: Costcenter): void {
    const status = this.isActive(c) ? CostCenterStatus.Inactive : CostCenterStatus.Active;
    this.service.update(c.costCenterId, { ...c, costCenterStatusId: status }).subscribe({
      next: () => {
        this.load();
        if (this.editingId() === c.costCenterId) this.form.patchValue({ active: status === CostCenterStatus.Active });
      },
      error: (err) => this.showError(err)
    });
  }

  async remove(c: Costcenter): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('costCenter.messages.confirmDelete', { name: this.name(c) }), { danger: true }))) return;
    this.service.delete(c.costCenterId).subscribe({
      next: () => {
        if (this.editingId() === c.costCenterId) this.newCostCenter();
        this.load();
      },
      error: (err) => this.showError(err)
    });
  }

  invalid(control: 'costCenterNameEn' | 'costCenterNameAr'): boolean {
    const c = this.form.controls[control];
    return c.invalid && c.touched;
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    const message = err.error?.message || (typeof err.error === 'string' ? err.error : null);
    this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
