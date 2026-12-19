import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Voucherservice } from '../../../core/services/finance/voucherservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { CASH_VOUCHER_TYPE_IDS, SYSTEM_VOUCHER_TYPE_ID, VoucherTypeItem } from '../../../shared/interfaces/journal-voucher';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showFormProblems } from '@shared/utils/form-problems';
// Accounting > Voucher types: Journal Voucher, Receipt Voucher, Payment Voucher and any added (debit settlement,
// credit settlement, invoice voucher ...), named in English and Arabic. The prefix starts the voucher codes
// (JV-2026-000001) and is fixed once the type has vouchers. A type vouchers use cannot be deleted (make it
// inactive); the journal voucher type (the system's vouchers use it) stays active.
@Component({
  selector: 'app-vouchertypes',
  imports: [ToolbarBack, CommonModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './vouchertypes.html',
})
export class VoucherTypes implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Voucherservice);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  readonly systemTypeId = SYSTEM_VOUCHER_TYPE_ID;
  types = signal<VoucherTypeItem[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);

  // 0 = adding a new type
  editingId = signal(0);
  readonly editing = computed(() => this.types().find(x => x.voucherTypeId === this.editingId()) ?? null);

  form = this.fb.nonNullable.group({
    prefixCode: ['', [Validators.required, Validators.maxLength(10), Validators.pattern(/^[A-Za-z0-9]+$/)]],
    nameEn: ['', [Validators.required, Validators.maxLength(50)]],
    nameAr: ['', [Validators.required, Validators.maxLength(50)]],
    isActive: [true],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.service.voucherTypeList().subscribe({
      next: (list) => {
        this.isLoading.set(false);
        // Receipt / payment vouchers have pages of their own: not journal voucher types
        this.types.set((list ?? []).filter(x => !CASH_VOUCHER_TYPE_IDS.includes(x.voucherTypeId)));
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      }
    });
  }

  newType(): void {
    this.editingId.set(0);
    this.form.reset({ prefixCode: '', nameEn: '', nameAr: '', isActive: true });
    this.form.controls.prefixCode.enable();
    this.form.controls.isActive.enable();
  }

  edit(x: VoucherTypeItem): void {
    this.editingId.set(x.voucherTypeId);
    this.form.reset({ prefixCode: x.prefixCode, nameEn: x.nameEn, nameAr: x.nameAr, isActive: x.isActive });
    // The codes already given keep their prefix; the journal voucher type stays active (the API refuses both too)
    if ((x.voucherCount ?? 0) > 0) this.form.controls.prefixCode.disable(); else this.form.controls.prefixCode.enable();
    if (x.voucherTypeId === this.systemTypeId) this.form.controls.isActive.disable(); else this.form.controls.isActive.enable();
  }

  save(): void {
    if (this.isSaving()) return;
    if (this.form.invalid) {
      showFormProblems(this.notice, this.transloco, this.form);   // names each missing / wrong field
      return;
    }
    const v = this.form.getRawValue();
    const body: VoucherTypeItem = {
      voucherTypeId: this.editingId(),
      prefixCode: v.prefixCode.trim().toUpperCase(),
      nameEn: v.nameEn.trim(),
      nameAr: v.nameAr.trim(),
      isActive: v.isActive,
    };
    this.isSaving.set(true);
    this.service.saveVoucherType(body).subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate('voucherTypes.messages.saved'), 'success');
        this.load();
        if (saved) this.edit(saved); else this.newType();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  canDelete(x: VoucherTypeItem): boolean {
    return x.voucherTypeId !== this.systemTypeId && (x.voucherCount ?? 0) === 0;
  }

  deleteHint(x: VoucherTypeItem): string {
    if (x.voucherTypeId === this.systemTypeId) return this.transloco.translate('voucherTypes.hints.system');
    if ((x.voucherCount ?? 0) > 0) return this.transloco.translate('voucherTypes.hints.used', { count: x.voucherCount ?? 0 });
    return this.transloco.translate('common.delete');
  }

  async remove(x: VoucherTypeItem): Promise<void> {
    if (!this.canDelete(x)) return;
    if (!(await this.notice.ask(this.transloco.translate('voucherTypes.messages.confirmDelete', { name: this.name(x) }), { danger: true }))) return;
    this.service.deleteVoucherType(x.voucherTypeId).subscribe({
      next: () => {
        if (this.editingId() === x.voucherTypeId) this.newType();
        this.load();
      },
      error: (err) => this.showError(err)
    });
  }

  name(x: VoucherTypeItem): string {
    return this.language.current() === 'ar' ? (x.nameAr || x.nameEn) : (x.nameEn || x.nameAr);
  }

  // An example of the type's next code (the year of today)
  example(prefix: string): string {
    return (prefix || 'XX').toUpperCase() + '-' + new Date().getFullYear() + '-000001';
  }

  invalid(control: 'prefixCode' | 'nameEn' | 'nameAr'): boolean {
    const c = this.form.controls[control];
    return c.invalid && c.touched;
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    const message = err.error?.message || (typeof err.error === 'string' ? err.error : null);
    this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
