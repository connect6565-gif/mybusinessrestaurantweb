import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Accountservice } from '../../../core/services/finance/accountservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { AccountTypeItem } from '../../../shared/interfaces/account-type';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showApiProblems, showFormProblems } from '@shared/utils/form-problems';

// Accounting > Settings > Account types: the type of a chart-of-accounts account (Bank, Cash Fund, Supplier,
// Employee, Inventory, Revenue, Expenses and any added), named in English and Arabic.
// The built-in types are renamed but never deleted (the system relies on them: supplier accounts, voucher payment
// methods, cheques); an added type is deleted only while no account or payment method uses it.
@Component({
  selector: 'app-accounttypes',
  imports: [ToolbarBack, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './accounttypes.html',
})
export class AccountTypes implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(Accountservice);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  types = signal<AccountTypeItem[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);
  search = signal('');

  // 0 = adding a new type
  editingId = signal(0);
  readonly editing = computed(() => this.types().find(x => x.accountTypeId === this.editingId()) ?? null);
  readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    return q ? this.types().filter(x => `${x.accountTypeNameEn} ${x.accountTypeNameAr}`.toLowerCase().includes(q)) : this.types();
  });

  form = this.fb.nonNullable.group({
    accountTypeNameEn: ['', [Validators.required, Validators.maxLength(100)]],
    accountTypeNameAr: ['', [Validators.required, Validators.maxLength(100)]],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.service.accountTypeList().subscribe({
      next: (list) => { this.isLoading.set(false); this.types.set(list ?? []); },
      error: (err) => { this.isLoading.set(false); this.showError(err); },
    });
  }

  newType(): void {
    this.editingId.set(0);
    this.form.reset({ accountTypeNameEn: '', accountTypeNameAr: '' });
  }

  edit(x: AccountTypeItem): void {
    this.editingId.set(x.accountTypeId);
    this.form.reset({ accountTypeNameEn: x.accountTypeNameEn ?? '', accountTypeNameAr: x.accountTypeNameAr ?? '' });
  }

  save(): void {
    if (this.isSaving()) return;
    const v = this.form.getRawValue();
    // The same name as another type (the API refuses it too)
    const others = this.types().filter(x => x.accountTypeId !== this.editingId());
    const extra: string[] = [];
    if (v.accountTypeNameEn.trim() && others.some(x => same(x.accountTypeNameEn, v.accountTypeNameEn)))
      extra.push(this.transloco.translate('accountTypes.messages.nameEnTaken'));
    if (v.accountTypeNameAr.trim() && others.some(x => same(x.accountTypeNameAr, v.accountTypeNameAr)))
      extra.push(this.transloco.translate('accountTypes.messages.nameArTaken'));
    if (this.form.invalid || extra.length) {
      showFormProblems(this.notice, this.transloco, this.form, {}, extra);   // names each missing / wrong field
      return;
    }
    const body: AccountTypeItem = {
      accountTypeId: this.editingId(),
      accountTypeNameEn: v.accountTypeNameEn.trim(),
      accountTypeNameAr: v.accountTypeNameAr.trim(),
    };
    this.isSaving.set(true);
    this.service.saveAccountType(body).subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate('accountTypes.messages.saved'), 'success');
        this.load();
        if (saved) this.edit(saved); else this.newType();
      },
      error: (err) => { this.isSaving.set(false); this.showError(err); },
    });
  }

  canDelete(x: AccountTypeItem): boolean {
    return !x.isBuiltIn && !(x.accountCount ?? 0) && !(x.methodCount ?? 0);
  }

  deleteHint(x: AccountTypeItem): string {
    if (x.isBuiltIn) return this.transloco.translate('accountTypes.hints.builtIn');
    if (x.accountCount) return this.transloco.translate('accountTypes.hints.usedAccounts', { count: x.accountCount });
    if (x.methodCount) return this.transloco.translate('accountTypes.hints.usedMethods', { count: x.methodCount });
    return this.transloco.translate('common.delete');
  }

  async remove(x: AccountTypeItem): Promise<void> {
    if (!this.canDelete(x)) {
      this.notice.say(this.deleteHint(x), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('accountTypes.messages.confirmDelete', { name: this.name(x) }), { danger: true }))) return;
    this.service.deleteAccountType(x.accountTypeId).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('accountTypes.messages.deleted'), 'success');
        if (this.editingId() === x.accountTypeId) this.newType();
        this.load();
      },
      error: (err) => this.showError(err),
    });
  }

  name(x: AccountTypeItem): string {
    return this.language.current() === 'ar' ? (x.accountTypeNameAr || x.accountTypeNameEn) : (x.accountTypeNameEn || x.accountTypeNameAr);
  }

  invalid(control: 'accountTypeNameEn' | 'accountTypeNameAr'): boolean {
    const c = this.form.controls[control];
    return c.invalid && c.touched;
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    if (showApiProblems(this.notice, this.transloco, err)) return;
    this.notice.say(this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function same(a: string | null | undefined, b: string): boolean {
  return (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
}
