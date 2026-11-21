import { ChangeDetectorRef, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { AbstractControl, FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Voucherservice } from '../../../core/services/finance/voucherservice';
import { Accountservice } from '../../../core/services/finance/accountservice';
import { Costcenterservice } from '../../../core/services/finance/costcenterservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { IAccount } from '../../../shared/interfaces/iaccount';
import { Costcenter, CostCenterStatus } from '../../../shared/interfaces/costcenter';
import { VoucherStatus } from '../../../shared/interfaces/voucher-status';
import { ChequeSequence, formatChequeNo, PAYMENT_VOUCHER_TYPE_ID, RECEIPT_VOUCHER_TYPE_ID, VoucherPaymentMethod } from '../../../shared/interfaces/journal-voucher';
import { leafAccounts } from '../../../shared/utils/leaf-accounts';
import { openPdf } from '../../../shared/utils/open-pdf';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { VoucherAttachments } from '../voucher-attachments/voucher-attachments';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Accounting > Receipt vouchers / Payment vouchers (route data kind: 'receipt' | 'payment').
// One cash or bank account and the lines it is received from / paid to:
//   receipt: Dr the cash / bank account (the total)  -  Cr each line
//   payment: Dr each line                             -  Cr the cash / bank account (the total)
// Saved as an ordinary voucher of type 2 (RV) / 3 (PV), period Normal; the API checks the accounts and the balance.
// The payment method (cash, cheque, KNET, bank transfer ...) decides which cash / bank accounts are offered: the
// account type set for it in Settings > Receipt & payment vouchers (receipts and payments separately).
// A voucher whose lines do not follow that layout (entered elsewhere before) is shown read-only.
type CashKind = 'receipt' | 'payment';

const VoucherStatusId = { Saved: 1, Posted: 2, Cancelled: 3 } as const;
// AccountTypes of the cash and bank accounts (1 Bank, 2 Cash Fund): offered when the method sets no account type
const CASH_ACCOUNT_TYPE_IDS = [1, 2];

@Component({
  selector: 'app-cash-voucher',
  imports: [ToolbarBack, CommonModule, ReactiveFormsModule, TranslocoDirective, DateInput, VoucherAttachments, SearchSelect],
  providers: [DatePipe],
  templateUrl: './cash-voucher.html',
})
export class CashVoucher implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly voucherService = inject(Voucherservice);
  private readonly accountService = inject(Accountservice);
  private readonly costCenterService = inject(Costcenterservice);
  private readonly userStateService = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly datePipe = inject(DatePipe);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly kind: CashKind = this.route.snapshot.data['kind'] === 'payment' ? 'payment' : 'receipt';
  readonly typeId = this.kind === 'payment' ? PAYMENT_VOUCHER_TYPE_ID : RECEIPT_VOUCHER_TYPE_ID;

  accounts = signal<IAccount[]>([]);                // every account (names of the lines already there)
  postable = signal<IAccount[]>([]);                // active accounts of the last level
  // The payment methods offered on vouchers (Settings) and the one chosen
  methods = signal<VoucherPaymentMethod[]>([]);
  methodId = signal<number | null>(null);
  readonly method = computed(() => this.methods().find(m => m.paymentMethodId === this.methodId()) ?? null);
  // Paid by cheque: the cheque no., date and (payment vouchers) the payee
  readonly isCheque = computed(() => !!this.method()?.isCheque);
  // Payment vouchers: the cheque book of the bank account paid from; numbered on save when it is automatic
  private sequences = signal<ChequeSequence[]>([]);
  private cashAccountId = signal<number | null>(null);
  readonly autoChequeNo = computed(() => {
    if (this.kind !== 'payment' || !this.isCheque()) return null;
    const s = this.sequences().find(x => x.accountId === this.cashAccountId());
    return s?.isSetUp && s.isAuto ? formatChequeNo(s.nextNumber, s.digits) : null;
  });
  // The account type of the chosen method for this kind of voucher (null: the cash and bank accounts)
  readonly methodAccountTypeId = computed(() => {
    const m = this.method();
    return m ? (this.kind === 'receipt' ? m.receiptAccountTypeId : m.paymentAccountTypeId) ?? null : null;
  });
  readonly cashAccounts = computed(() => {
    const typeId = this.methodAccountTypeId();
    const cash = this.postable().filter(a => typeId ? Number(a.accountTypeId) === typeId : CASH_ACCOUNT_TYPE_IDS.includes(Number(a.accountTypeId)));
    const list = cash.length || typeId ? cash : this.postable();   // no cash / bank accounts set up: any posting account
    // In account code order: the first is the default of a new voucher
    return [...list].sort((a, b) => (a.accountCode ?? '').localeCompare(b.accountCode ?? '', undefined, { numeric: true }));
  });
  // Accounts of the voucher on screen that are no longer posting accounts (inactive, now a parent): still shown
  private shownIds = signal<number[]>([]);
  readonly lineOptions = computed(() => this.toOptions(this.postable()));
  readonly cashOptions = computed(() => this.toOptions(this.cashAccounts()));
  costCenters = signal<Costcenter[]>([]);
  voucherStatus = signal<VoucherStatus[]>([]);

  isAuto = signal(false);
  isCancelled = signal(false);
  isPosted = signal(false);                         // read-only until its posting is cancelled
  irregular = signal(false);                        // lines this page cannot show as cash + lines: read-only
  isSaving = signal(false);

  form!: FormGroup;

  // Search
  showSearchModal = signal(false);
  searchForm!: FormGroup;
  searchResults = signal<any[]>([]);
  searched = signal(false);

  ngOnInit(): void {
    this.form = this.fb.group({
      voucherId: [0],
      voucherCode: [''],
      voucherDate: [this.todayIso(), Validators.required],
      voucherStatusId: [{ value: VoucherStatusId.Saved, disabled: true }],
      voucherPeriodId: [1],            // always Normal (not shown)
      paymentMethodId: [null as number | null, Validators.required],
      reference: ['', Validators.maxLength(100)],
      chequeNo: ['', Validators.maxLength(30)],        // paid by cheque
      chequeDate: [''],                                // yyyy-MM-dd; empty: the voucher's date
      payeeName: ['', Validators.maxLength(150)],      // payment vouchers: the name on the cheque
      voucherDescription: ['', Validators.required],
      cashAccountId: [null as number | null, Validators.required],
      lines: this.fb.array([]),
    });
    this.addLine();
    this.searchForm = this.fb.group({
      voucherCode: [''], voucherDescription: [''], dateFrom: [''], dateTo: [''], reference: [''],
    });
    // Another method: its cash / bank accounts (the first is filled in when the one chosen is not offered)
    this.form.get('paymentMethodId')?.valueChanges.subscribe(id => {
      this.methodId.set(Number(id) || null);
      if (this.isReadOnly()) return;
      this.fitCashAccount();
    });

    this.form.get('cashAccountId')?.valueChanges.subscribe(id => this.cashAccountId.set(Number(id) || null));
    if (this.kind === 'payment') this.loadSequences();

    this.voucherService.paymentMethods().subscribe({
      next: (res) => {
        this.methods.set(res ?? []);
        if (!this.form.get('paymentMethodId')?.value && this.savedVoucherId() === 0) this.setDefaultMethod();
      },
      error: (err) => console.log('Failed to load the payment methods', err)
    });

    this.accountService.getAll().subscribe({
      next: (res) => {
        this.accounts.set(res ?? []);
        this.postable.set(leafAccounts(res ?? []));
        if (!this.isReadOnly()) this.fitCashAccount();
      },
      error: (err) => console.log('Failed to load accounts', err)
    });
    this.costCenterService.getAll().subscribe({
      next: (res) => this.costCenters.set(res ?? []),
      error: (err) => console.log('Failed to load cost centers', err)
    });
    this.voucherService.getVoucherStatus().subscribe({
      next: (res) => this.voucherStatus.set(res ?? []),
      error: (err) => console.log('Failed to load voucher status', err)
    });
  }

  get lines(): FormArray {
    return this.form.get('lines') as FormArray;
  }

  private newLine(accountId: number | null = null, costCenterId: number | null = null, amount = 0, note = ''): FormGroup {
    return this.fb.group({
      accountId: [accountId, Validators.required],
      costCenterId: [costCenterId],
      amount: [amount, [Validators.required, Validators.min(0.001)]],
      detailDescription: [note],
    });
  }

  addLine(): void {
    if (this.isReadOnly()) return;
    this.lines.push(this.newLine());
  }

  removeLine(i: number): void {
    if (this.isReadOnly()) return;
    if (this.lines.length > 1) this.lines.removeAt(i);
    else this.lines.at(0).reset({ accountId: null, costCenterId: null, amount: 0, detailDescription: '' });
    this.form.markAsDirty();
  }

  total(): number {
    return (this.lines.getRawValue() as any[]).reduce((s, l) => s + (Number(l.amount) || 0), 0);
  }

  // ---- State ----
  savedVoucherId(): number {
    return Number(this.form?.getRawValue().voucherId) || 0;
  }

  isReadOnly(): boolean {
    return this.isAuto() || this.isCancelled() || this.isPosted() || this.irregular();
  }

  readOnlyMessage(): string {
    if (this.isCancelled()) return this.transloco.translate('voucher.messages.cancelledReadOnly');
    if (this.isAuto()) return this.transloco.translate('voucher.messages.autoReadOnly');
    if (this.isPosted()) return this.transloco.translate('voucher.messages.postedReadOnly');
    if (this.irregular()) return this.transloco.translate('cashVoucher.irregular');
    return '';
  }

  canCancel(): boolean {
    return this.savedVoucherId() > 0 && !this.isAuto() && !this.isCancelled()
      && Number(this.form.getRawValue().voucherStatusId) !== VoucherStatusId.Posted;
  }

  private applyState(isAuto: boolean, isCancelled: boolean, irregular: boolean, isPosted = false): void {
    this.isAuto.set(isAuto);
    this.isCancelled.set(isCancelled);
    this.isPosted.set(isPosted);
    this.irregular.set(irregular);
    if (this.isReadOnly()) this.form.disable({ emitEvent: false });
    else {
      this.form.enable({ emitEvent: false });
      this.form.get('voucherStatusId')?.disable({ emitEvent: false });
    }
  }

  // ---- Accounts ----
  accountLabel(a: IAccount): string {
    const name = this.language.current() === 'ar' ? (a.accountNameAr || a.accountNameEn) : (a.accountNameEn || a.accountNameAr);
    return `${a.accountCode ?? ''} - ${name ?? ''}`;
  }

  // The accounts offered, plus those the voucher on screen already has
  private toOptions(list: IAccount[]): SearchOption[] {
    const ids = new Set(list.map(a => a.accountId));
    const extra = this.shownIds().filter(id => !ids.has(id))
      .map(id => this.accounts().find(a => a.accountId === id)).filter((a): a is IAccount => !!a);
    return [...extra, ...list].map(a => ({
      id: a.accountId,
      label: this.accountLabel(a),
      searchText: `${a.accountNameEn ?? ''} ${a.accountNameAr ?? ''}`,
    }));
  }

  costCenterOptions(row: AbstractControl): Costcenter[] {
    const selected = row.get('costCenterId')?.value;
    return this.costCenters().filter(c => c.costCenterStatusId !== CostCenterStatus.Inactive || c.costCenterId === selected);
  }

  costCenterName(c: Costcenter): string {
    return this.language.current() === 'ar' ? (c.costCenterNameAr || c.costCenterNameEn) : (c.costCenterNameEn || c.costCenterNameAr);
  }

  // ---- Payment methods ----
  // The methods offered on vouchers, plus the one the voucher on screen already has
  methodOptions(): VoucherPaymentMethod[] {
    const own = Number(this.form?.get('paymentMethodId')?.value) || 0;
    return this.methods().filter(m => m.isVoucherEnabled || m.paymentMethodId === own);
  }

  methodName(m: VoucherPaymentMethod | null | undefined): string {
    if (!m) return '';
    return this.language.current() === 'ar' ? (m.nameAr || m.nameEn || '') : (m.nameEn || m.nameAr || '');
  }

  resultMethodName(r: any): string {
    return this.language.current() === 'ar' ? (r.paymentMethodNameAr || r.paymentMethodNameEn || '') : (r.paymentMethodNameEn || r.paymentMethodNameAr || '');
  }

  private setDefaultMethod(): void {
    const first = this.methods().filter(m => m.isVoucherEnabled).sort((a, b) => a.voucherSortOrder - b.voucherSortOrder)[0];
    this.form.get('paymentMethodId')?.setValue(first?.paymentMethodId ?? null);
  }

  // The cash / bank account fits the method: the one chosen stays if offered, else the first offered (the first cash
  // fund for cash, the first bank for KNET ...); the user can choose another
  private fitCashAccount(): void {
    const ctrl = this.form.get('cashAccountId');
    if (!ctrl) return;
    const offered = this.cashAccounts();
    const current = Number(ctrl.value) || 0;
    if (current && offered.some(a => a.accountId === current)) return;
    ctrl.setValue(offered[0]?.accountId ?? null);
  }

  // ---- New / save ----
  newVoucher(): void {
    this.applyState(false, false, false);
    this.form.reset({
      voucherId: 0, voucherCode: '', voucherDate: this.todayIso(), voucherStatusId: VoucherStatusId.Saved,
      voucherPeriodId: 1, paymentMethodId: null, reference: '', voucherDescription: '', cashAccountId: null,
      chequeNo: '', chequeDate: '', payeeName: '',
    });
    this.lines.clear();
    this.addLine();
    this.setDefaultMethod();
  }

  save(): void {
    if (this.isReadOnly()) {
      this.notice.say(this.readOnlyMessage(), 'warning');
      return;
    }
    if (this.isSaving()) return;
    const v = this.form.getRawValue();
    const lines = (v.lines as any[]);
    const problems: string[] = [];
    if (!v.voucherDate) problems.push(this.transloco.translate('cashVoucher.problems.date'));
    if (!v.paymentMethodId) problems.push(this.transloco.translate('cashVoucher.problems.method'));
    if (this.isCheque()) {
      // Empty: the bank account's next number when it numbers automatically
      if (!(v.chequeNo ?? '').trim() && !this.autoChequeNo()) problems.push(this.transloco.translate('cashVoucher.problems.chequeNo'));
      if (this.kind === 'payment' && !(v.payeeName ?? '').trim()) problems.push(this.transloco.translate('cashVoucher.problems.payee'));
    }
    if (!v.cashAccountId) problems.push(this.transloco.translate('cashVoucher.problems.cashAccount.' + this.kind));
    if (!(v.voucherDescription ?? '').trim()) problems.push(this.transloco.translate('cashVoucher.problems.description'));
    if (!lines.length) problems.push(this.transloco.translate('cashVoucher.problems.noLines'));
    lines.forEach((l, i) => {
      if (!l.accountId) problems.push(this.transloco.translate('cashVoucher.problems.lineAccount', { line: i + 1 }));
      else if (Number(l.accountId) === Number(v.cashAccountId)) problems.push(this.transloco.translate('cashVoucher.problems.lineIsCash', { line: i + 1 }));
      if (!(Number(l.amount) > 0)) problems.push(this.transloco.translate('cashVoucher.problems.lineAmount', { line: i + 1 }));
    });
    if (problems.length) {
      this.form.markAllAsTouched();
      this.notice.say(problems.join('\n'), 'warning');
      return;
    }

    const total = Math.round(this.total() * 1000) / 1000;
    const description = v.voucherDescription.trim();
    const cashLine = {
      accountId: Number(v.cashAccountId), costCenterId: null,
      debit: this.kind === 'receipt' ? total : 0, credit: this.kind === 'payment' ? total : 0,
      detailDescription: description,
    };
    const details = lines.map(l => ({
      accountId: Number(l.accountId), costCenterId: l.costCenterId || null,
      debit: this.kind === 'payment' ? Number(l.amount) : 0, credit: this.kind === 'receipt' ? Number(l.amount) : 0,
      detailDescription: (l.detailDescription ?? '').trim() || description,
    }));
    const payload: any = {
      voucherId: Number(v.voucherId) || 0,
      voucherCode: v.voucherCode || '',
      voucherDate: this.apiDate(v.voucherDate),
      voucherTypeId: this.typeId,
      voucherStatusId: VoucherStatusId.Saved,
      totalAmount: total,
      voucherDescription: description,
      voucherPeriodId: 1,
      paymentMethodId: Number(v.paymentMethodId) || null,
      reference: (v.reference ?? '').trim() || null,
      chequeNo: this.isCheque() ? (v.chequeNo ?? '').trim() || null : null,
      chequeDate: this.isCheque() ? (v.chequeDate || v.voucherDate || null) : null,
      payeeName: this.isCheque() && this.kind === 'payment' ? (v.payeeName ?? '').trim() || null : null,
      userId: this.userStateService.currentUser()?.userId,
      details: this.kind === 'receipt' ? [cashLine, ...details] : [...details, cashLine],
    };

    const id = payload.voucherId;
    this.isSaving.set(true);
    const request = id ? this.voucherService.updateVoucher(id, payload) : this.voucherService.saveVoucher(payload);
    request.subscribe({
      next: (res: any) => {
        this.isSaving.set(false);
        if (!id) {
          this.form.patchValue({ voucherId: res.voucherId, voucherCode: res.voucherCode }, { emitEvent: false });
          this.notice.say(this.transloco.translate('voucher.messages.saved', { code: res.voucherCode }), 'success');
        } else {
          this.notice.say(this.transloco.translate('voucher.messages.updated'), 'success');
        }
        this.form.markAsPristine();
        this.cdr.detectChanges();
        // The cheque number given on save (and the next one of the cheque book)
        if (this.kind === 'payment' && this.isCheque()) {
          this.load(id || res.voucherId);
          this.loadSequences();
        }
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  private loadSequences(): void {
    this.voucherService.chequeSequences().subscribe({
      next: (res) => this.sequences.set(res ?? []),
      error: () => this.sequences.set([])
    });
  }

  // ---- Load ----
  load(voucherId: number): void {
    this.voucherService.getVoucherById(voucherId).subscribe({
      next: (full: any) => {
        const details: any[] = full.details ?? [];
        // receipt: the one debit line is the cash / bank account, the credit lines are the lines (payment: mirrored)
        const cashSide = (d: any) => this.kind === 'receipt' ? Number(d.debit) > 0 && !Number(d.credit) : Number(d.credit) > 0 && !Number(d.debit);
        const lineSide = (d: any) => this.kind === 'receipt' ? Number(d.credit) > 0 && !Number(d.debit) : Number(d.debit) > 0 && !Number(d.credit);
        const cash = details.filter(cashSide);
        const rest = details.filter(d => !cash.includes(d));
        const irregular = cash.length !== 1 || !rest.length || !rest.every(lineSide);

        this.shownIds.set(details.map(d => Number(d.accountId)));
        this.form.reset({
          voucherId: full.voucherId,
          voucherCode: full.voucherCode,
          voucherDate: full.voucherDate ? this.datePipe.transform(full.voucherDate, 'yyyy-MM-dd') : '',
          voucherStatusId: full.voucherStatusId || VoucherStatusId.Saved,
          voucherPeriodId: full.voucherPeriodId || 1,
          paymentMethodId: full.paymentMethodId ?? null,
          reference: full.reference ?? '',
          chequeNo: full.chequeNo ?? '',
          chequeDate: full.chequeDate ? this.datePipe.transform(full.chequeDate, 'yyyy-MM-dd') : '',
          payeeName: full.payeeName ?? '',
          voucherDescription: full.voucherDescription ?? '',
          cashAccountId: cash[0]?.accountId ?? null,
        }, { emitEvent: false });
        this.methodId.set(full.paymentMethodId ?? null);
        this.cashAccountId.set(cash[0]?.accountId ?? null);
        this.lines.clear();
        for (const d of (irregular ? details.filter(d => d !== cash[0]) : rest)) {
          const amount = this.kind === 'receipt' ? Number(d.credit) - Number(d.debit) : Number(d.debit) - Number(d.credit);
          this.lines.push(this.newLine(d.accountId, d.costCenterId || null, amount, d.detailDescription ?? ''));
        }
        if (!this.lines.length) this.lines.push(this.newLine());
        this.applyState(!!full.isAuto, full.voucherStatusId === VoucherStatusId.Cancelled, irregular,
          full.voucherStatusId === VoucherStatusId.Posted);
        this.form.markAsPristine();
        this.closeSearch();
        this.cdr.detectChanges();
      },
      error: (err) => this.showError(err)
    });
  }

  // ---- Cheque: a saved payment voucher paid by cheque ----
  canPrintCheque(): boolean {
    return this.kind === 'payment' && this.savedVoucherId() > 0 && this.isCheque() && !this.isCancelled();
  }

  async printCheque(): Promise<void> {
    if (!this.canPrintCheque()) return;
    if (this.form.dirty && !this.isReadOnly()
      && !(await this.notice.ask(this.transloco.translate('voucher.messages.printUnsaved')))) return;
    openPdf(this.voucherService.printCheque(this.savedVoucherId(), this.language.current()), (err) => this.showError(err), this.transloco);
  }

  // ---- Print / cancel ----
  async print(): Promise<void> {
    const id = this.savedVoucherId();
    if (!id) {
      this.notice.say(this.transloco.translate('voucher.messages.saveBeforePrint'), 'warning');
      return;
    }
    if (this.form.dirty && !this.isReadOnly()
      && !(await this.notice.ask(this.transloco.translate('voucher.messages.printUnsaved')))) return;
    openPdf(this.voucherService.printVoucher(id, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  // ---- Posting: a saved manual voucher becomes Posted (read-only); cancelling the posting makes it editable again ----
  canPost(): boolean {
    return this.savedVoucherId() > 0 && !this.isAuto() && !this.isCancelled() && !this.isPosted();
  }

  canUnpost(): boolean {
    return this.savedVoucherId() > 0 && !this.isAuto() && this.isPosted();
  }

  async postVoucher(): Promise<void> {
    if (!this.canPost()) return;
    if (this.form.dirty) {
      this.notice.say(this.transloco.translate('voucher.messages.saveBeforePost'), 'warning');
      return;
    }
    const id = this.savedVoucherId();
    const code = this.form.getRawValue().voucherCode || ('#' + id);
    if (!(await this.notice.ask(this.transloco.translate('voucher.messages.confirmPost', { code })))) return;
    this.voucherService.postVoucher(id).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('voucher.messages.posted', { code }), 'success');
        this.load(id);
      },
      error: (err) => this.showError(err)
    });
  }

  async unpostVoucher(): Promise<void> {
    if (!this.canUnpost()) return;
    const id = this.savedVoucherId();
    const code = this.form.getRawValue().voucherCode || ('#' + id);
    if (!(await this.notice.ask(this.transloco.translate('voucher.messages.confirmUnpost', { code }), { danger: true }))) return;
    this.voucherService.unpostVoucher(id).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('voucher.messages.unposted', { code }), 'success');
        this.load(id);
      },
      error: (err) => this.showError(err)
    });
  }

  async cancel(): Promise<void> {
    if (!this.canCancel()) return;
    const id = this.savedVoucherId();
    const code = this.form.getRawValue().voucherCode || ('#' + id);
    if (!(await this.notice.ask(this.transloco.translate('voucher.messages.confirmCancel', { code }), { danger: true }))) return;
    this.voucherService.cancelVoucher(id).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('voucher.messages.cancelled', { code }), 'success');
        this.load(id);
      },
      error: (err) => this.showError(err)
    });
  }

  // ---- Search ----
  openSearch(): void {
    this.showSearchModal.set(true);
  }

  closeSearch(): void {
    this.showSearchModal.set(false);
    this.searchForm.reset({ voucherCode: '', voucherDescription: '', dateFrom: '', dateTo: '', reference: '' });
    this.searchResults.set([]);
    this.searched.set(false);
  }

  search(): void {
    const criteria = { ...this.searchForm.value, voucherTypeId: this.typeId };
    this.voucherService.voucherSearch(criteria).subscribe({
      next: (res) => {
        this.searchResults.set((res ?? []).filter(r => Number(r.voucherTypeId) === this.typeId));
        this.searched.set(true);
      },
      error: (err) => this.showError(err)
    });
  }

  // ---- Helpers ----
  private todayIso(): string {
    return this.datePipe.transform(new Date(), 'yyyy-MM-dd') ?? '';
  }

  // yyyy-MM-dd from the date field, with the time of now (as the journal voucher page sends it)
  private apiDate(iso: string): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${iso}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    if (err?.error?.errors) {
      this.notice.say(this.transloco.translate('messages.validationErrors') + '\n' + JSON.stringify(err.error.errors, null, 2), 'warning');
      return;
    }
    const message = err?.error?.message || (typeof err?.error === 'string' ? err.error : null);
    this.notice.say(message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
