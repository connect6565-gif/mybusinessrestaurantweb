import { leafAccounts } from '../../../shared/utils/leaf-accounts';
import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, FormArray, ReactiveFormsModule, FormControl, AbstractControl } from '@angular/forms';
import { Voucherservice } from '../../../core/services/finance//voucherservice';
import { Accountservice } from '../../../core/services/finance/accountservice';
import { IAccount } from '../../../shared/interfaces/iaccount';
import { VoucherType } from '../../../shared/interfaces/voucher-type';
import { VoucherStatus } from '../../../shared/interfaces/voucher-status';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Costcenterservice } from '../../../core/services/finance/costcenterservice';
import { Costcenter, CostCenterStatus } from '../../../shared/interfaces/costcenter';
import { LanguageService } from '../../../core/i18n/languageservice';
import { openPdf } from '../../../shared/utils/open-pdf';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { CASH_VOUCHER_TYPE_IDS, VOUCHER_PERIODS } from '../../../shared/interfaces/journal-voucher';
import { VoucherAttachments } from '../voucher-attachments/voucher-attachments';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// VoucherStatus ids (fixed)
const VoucherStatusId = {
  Saved: 1,
  Posted: 2,
  Cancelled: 3,
} as const;

@Component({
  selector: 'app-voucher',
  standalone: true,
  imports: [ToolbarBack, DateInput, CommonModule, ReactiveFormsModule, TranslocoDirective, VoucherAttachments],
  providers: [DatePipe],
  templateUrl: './voucher.html',
  styleUrl: './voucher.css',
})
export class Voucher implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly fb = inject(FormBuilder);
  private readonly voucherService = inject(Voucherservice);
  private readonly accountService = inject(Accountservice);
  private readonly userStateService = inject(UserStateService);
  private readonly datePipe = inject(DatePipe);
  private cdr = inject(ChangeDetectorRef);
  private readonly transloco = inject(TranslocoService);
  private readonly costCenterService = inject(Costcenterservice);
  private readonly language = inject(LanguageService);
  accounts: IAccount[] = [];          // every account (the names of the lines already there)
  postable: IAccount[] = [];          // the active last-level accounts: the only ones offered when an account is searched
  costCenters = signal<Costcenter[]>([]);
  voucherForm!: FormGroup;
  filteredAccounts: IAccount[] = [];
  showDropdown = false;
  // Dynamic tracking control instance isolated for search UI interactions
  accountSearchCtrl = new FormControl('');

  // search 
  showSearchModal = signal(false);
  voucherSearchForm!: FormGroup;
  searchResults: any[] = [];

  //voucher types for dropdown
  // voucherTypes: VoucherType[] = [];
  voucherTypes = signal<VoucherType[]>([]);
  // voucherStatus: VoucherStatus[] = [];
  voucherStatus = signal<VoucherStatus[]>([]);

  // The voucher on screen was created by the system (e.g. Accounting Post) / is cancelled: shown read-only
  isAuto = signal(false);
  isCancelled = signal(false);
  isPosted = signal(false);

  // The periods (fixed: 1 Normal, 2 Opening, 3 Closing) and the files of the voucher on screen
  readonly periods = VOUCHER_PERIODS;

  ngOnInit(): void {
    this.loadAccounts();
    this.loadCostCenters();
    this.getVoucherTypes();
    this.getVoucherStatus();
    this.initForm();
    this.voucherForm.get('voucherStatusId')?.disable();
    this.voucherSearchForm = this.fb.group({
      voucherCode: [''],
      voucherDescription: [''],
      dateFrom: [''],
      dateTo: [''],
      isAuto: [''],  // '' all, 'false' manual, 'true' automatic
      voucherTypeId: [null as number | null],
      voucherPeriodId: [null as number | null],   // 1 Normal, 2 Opening, 3 Closing
      reference: ['']
    });
  }

  // The types of this page: all but receipt and payment vouchers (pages of their own)
  journalTypes(): VoucherType[] {
    return this.voucherTypes().filter(x => !CASH_VOUCHER_TYPE_IDS.includes(x.voucherTypeId));
  }

  // The active types, plus an inactive one the voucher on screen already has
  voucherTypeOptions(): VoucherType[] {
    const selected = Number(this.voucherForm?.get('voucherTypeId')?.value) || 0;
    return this.journalTypes().filter(x => x.isActive !== false || x.voucherTypeId === selected);
  }

  // A search result's type, in the user's language
  resultTypeName(r: any): string {
    return this.language.current() === 'ar' ? (r.voucherTypeNameAr || r.voucherTypeNameEn || '') : (r.voucherTypeNameEn || r.voucherTypeNameAr || '');
  }

  periodClass(periodId: number | null | undefined): string {
    switch (Number(periodId)) {
      case 2: return 'bg-emerald-100 text-emerald-800';
      case 3: return 'bg-amber-100 text-amber-800';
      default: return 'bg-gray-100 text-gray-700';
    }
  }

  getVoucherTypes(): void {
    this.voucherService.getVoucherTypes().subscribe({
      next: (res) => {
        this.voucherTypes.set(res);
      },
      error: (err) => {
        console.log("Failed to load voucher types", err);
      }
    })
  }

  getVoucherStatus(): void {
    this.voucherService.getVoucherStatus().subscribe({
      next: (res) => {
        this.voucherStatus.set(res);
      },
      error: (err) => {
        console.log("Failed to load voucher status", err);
      }
    })
  }

  private initForm(): void {
    const today = new Date();
    const formattedToday = this.datePipe.transform(today, 'dd-MM-yyyy');
    this.voucherForm = this.fb.group({
      voucherId: [0],
      voucherCode: [''],
      voucherDate: [formattedToday, Validators.required],
      voucherTypeId: [0, Validators.required], // 1 for JV
      voucherStatusId: [1, Validators.required], // 1 for Draft
      totalAmount: [0, Validators.required],
      voucherDescription: ['', Validators.required],
      voucherPeriodId: [1, Validators.required],   // 1 Normal, 2 Opening, 3 Closing
      reference: ['', Validators.maxLength(100)],
      userId: [''], // Assuming you will set this from the logged-in user context
      details: this.fb.array([], Validators.minLength(2))
    });
    this.details.valueChanges.subscribe(() => {
      this.calculateTotalAmount();
    });
    // A journal voucher gets the normal type until another is chosen; other vouchers have none
    // Start with one empty row
    this.addRow();
    this.addRow();
  }

  // Getter for easy access in template and code
  get details(): FormArray {
    return this.voucherForm.get('details') as FormArray;
  }

  loadAccounts(): void {
    this.accountService.getAll().subscribe({
      next: (res) => {
        this.accounts = res;
        this.postable = leafAccounts(res);
        this.filteredAccounts = [...this.postable];
      },
      error: (err) => {
        console.log("Failed to load accounts", err);
      }
    })
  }

  loadCostCenters(): void {
    this.costCenterService.getAll().subscribe({
      next: (res) => this.costCenters.set(res),
      error: (err) => console.log('Failed to load cost centers', err)
    });
  }

  // A line's choices: the active cost centers, plus an inactive one the line already has
  costCenterOptions(row: AbstractControl): Costcenter[] {
    const selected = row.get('costCenterId')?.value;
    return this.costCenters().filter(c => c.costCenterStatusId !== CostCenterStatus.Inactive || c.costCenterId === selected);
  }

  costCenterName(c: Costcenter): string {
    return this.language.current() === 'ar'
      ? (c.costCenterNameAr || c.costCenterNameEn)
      : (c.costCenterNameEn || c.costCenterNameAr);
  }

  addRow(): void {
    const row = this.fb.group({
      accountId: [null, Validators.required],
      costCenterId: [null],
      debit: [0, [Validators.required, Validators.min(0)]],
      credit: [0, [Validators.required, Validators.min(0)]],
      detailDescription: ['']
    });
    this.details.push(row);
  }

  // The voucher on screen as loaded: automatic, cancelled or posted (all read-only)
  private setVoucherState(isAuto: boolean, isCancelled: boolean, isPosted = false): void {
    this.isAuto.set(isAuto);
    this.isCancelled.set(isCancelled);
    this.isPosted.set(isPosted);
    if (isAuto || isCancelled || isPosted) {
      this.voucherForm.disable({ emitEvent: false });
    } else {
      // A manual voucher is editable (its status always comes from the system)
      this.voucherForm.enable({ emitEvent: false });
      this.voucherForm.get('voucherStatusId')?.disable({ emitEvent: false });
    }
  }

  // Why the voucher on screen cannot be changed ('' = it can)
  readOnlyMessage(): string {
    if (this.isCancelled()) return this.transloco.translate('voucher.messages.cancelledReadOnly');
    if (this.isAuto()) return this.transloco.translate('voucher.messages.autoReadOnly');
    if (this.isPosted()) return this.transloco.translate('voucher.messages.postedReadOnly');
    return '';
  }

  isReadOnly(): boolean {
    return this.isAuto() || this.isCancelled() || this.isPosted();
  }

  // The saved voucher on screen (0 = a new one, not saved yet)
  savedVoucherId(): number {
    return Number(this.voucherForm.getRawValue().voucherId) || 0;
  }

  // A manual voucher that is saved, not cancelled and not posted can be cancelled
  canCancel(): boolean {
    return this.savedVoucherId() > 0 && !this.isAuto() && !this.isCancelled()
      && Number(this.voucherForm.getRawValue().voucherStatusId) !== VoucherStatusId.Posted;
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
    if (this.voucherForm.dirty) {
      this.notice.say(this.transloco.translate('voucher.messages.saveBeforePost'), 'warning');
      return;
    }
    const id = this.savedVoucherId();
    const code = this.voucherForm.getRawValue().voucherCode || ('#' + id);
    if (!(await this.notice.ask(this.transloco.translate('voucher.messages.confirmPost', { code })))) return;
    this.voucherService.postVoucher(id).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('voucher.messages.posted', { code }), 'success');
        this.loadSelectedVoucher({ voucherId: id });
      },
      error: (err) => this.handleApiError(err)
    });
  }

  async unpostVoucher(): Promise<void> {
    if (!this.canUnpost()) return;
    const id = this.savedVoucherId();
    const code = this.voucherForm.getRawValue().voucherCode || ('#' + id);
    if (!(await this.notice.ask(this.transloco.translate('voucher.messages.confirmUnpost', { code }), { danger: true }))) return;
    this.voucherService.unpostVoucher(id).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('voucher.messages.unposted', { code }), 'success');
        this.loadSelectedVoucher({ voucherId: id });
      },
      error: (err) => this.handleApiError(err)
    });
  }

  async printVoucher(): Promise<void> {
    const id = this.savedVoucherId();
    if (!id) {
      this.notice.say(this.transloco.translate('voucher.messages.saveBeforePrint'), 'warning');
      return;
    }
    if (this.voucherForm.dirty && !this.isReadOnly()
      && !(await this.notice.ask(this.transloco.translate('voucher.messages.printUnsaved')))) return;
    openPdf(this.voucherService.printVoucher(id, this.language.current()), (err) => this.handleApiError(err), this.transloco);
  }

  // Status "Canceled": kept for the record, left out of the reports, read-only from now on
  async cancelVoucher(): Promise<void> {
    if (!this.canCancel()) return;
    const id = this.savedVoucherId();
    const code = this.voucherForm.getRawValue().voucherCode || ('#' + id);
    if (!(await this.notice.ask(this.transloco.translate('voucher.messages.confirmCancel', { code }), { danger: true }))) return;
    this.voucherService.cancelVoucher(id).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('voucher.messages.cancelled', { code }), 'success');
        this.loadSelectedVoucher({ voucherId: id });   // reload: status Canceled, read-only
      },
      error: (err) => this.handleApiError(err)
    });
  }

  removeRow(index: number): void {
    if (this.isReadOnly()) return;
    if (this.details.length > 1) {
      this.details.removeAt(index);
    } else {
      this.details.reset(); // Keep at least one row
    }
  }

  submit(): void {
    if (this.isReadOnly()) {
      this.notice.say(this.readOnlyMessage(), 'warning');
      return;
    }
    if (this.voucherForm.get('voucherTypeId')?.value === 0) {
      this.notice.say(this.transloco.translate('voucher.messages.selectType'), 'warning');
      return;
    }
    if (this.voucherForm.invalid) {
      console.error('--- Form Validation Failure Details ---');
      Object.keys(this.voucherForm.controls).forEach(key => {
        const controlErrors = this.voucherForm.get(key)?.errors;
        if (controlErrors != null) {
          console.error(`Field [${key}] is invalid. Error payload:`, controlErrors);
        }
      });
      return; // Exit out safely
    }

    if (this.voucherForm.invalid) {
      this.voucherForm.markAllAsTouched();
      return;
    }
    if (!this.isBalanced()) {
      this.notice.say(this.transloco.translate('voucher.messages.notBalanced'), 'warning');
      return;
    }

    const payload = { ...this.voucherForm.getRawValue() };
    const currentVoucherId = Number(payload.voucherId) || 0;
    const dateParts = payload.voucherDate.split(/[\/-]/); // ["16", "05", "2026"]
    // A year first (yyyy-MM-dd): turned round, so the year is never read as the day
    if (dateParts.length === 3 && dateParts[0].length === 4) dateParts.reverse();
    if (dateParts.length === 3) {
      const now = new Date();

      // Create a local date object matching the user's current exact time
      const localDate = new Date(
        +dateParts[2],          // Year
        +dateParts[1] - 1,      // Month (0-indexed)
        +dateParts[0],          // Day
        now.getHours(),         // Keep current hour (17)
        now.getMinutes(),       // Keep current minute (41)
        now.getSeconds(),       // Keep current second (30)
        now.getMilliseconds()
      );

      // 3. CRITICAL: Format it as a local ISO-like string manually 
      // This extracts: YYYY-MM-DDTHH:mm:ss without shifting to UTC
      const year = localDate.getFullYear();
      const month = String(localDate.getMonth() + 1).padStart(2, '0');
      const day = String(localDate.getDate()).padStart(2, '0');
      const hours = String(localDate.getHours()).padStart(2, '0');
      const minutes = String(localDate.getMinutes()).padStart(2, '0');
      const seconds = String(localDate.getSeconds()).padStart(2, '0');

      // Combines to: "2026-05-16T17:41:30"
      payload.voucherDate = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
    }

    payload.userId = this.userStateService.currentUser()?.userId;
    payload.voucherPeriodId = Number(payload.voucherPeriodId) || 1;
    payload.reference = (payload.reference ?? '').trim() || null;
    payload.totalAmount = parseFloat(payload.totalAmount) || 0;

    if (currentVoucherId === 0) {
      this.voucherService.saveVoucher(payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('voucher.messages.saved', { code: res.voucherCode }), 'success');
          this.resetValidationAndRefresh(res.voucherId, res.voucherCode);
        },
        error: (err) => {
          console.error("Full Error Object Details:", err);
          this.handleApiError(err)
          // Check if .NET validation errors exist in the response
          if (err.error && err.error.errors) {
            console.error("Validation Failures reported by .NET:", err.error.errors);
            this.notice.say(this.transloco.translate('messages.validationErrors') + '\n' + JSON.stringify(err.error.errors, null, 2), 'warning');
          } else {
            this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
          }
        }
      });
    }
    else {
      this.voucherService.updateVoucher(currentVoucherId, payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('voucher.messages.updated'), 'success');

          this.voucherForm.markAsPristine();
          this.voucherForm.markAsUntouched();
          this.cdr.detectChanges();
        },
        error: (err) => this.handleApiError(err)
      });
    }
  }

  private isBalanced(): boolean {
    const rows = this.details.value;
    const totalDebit = rows.reduce((sum: number, row: any) => sum + (row.debit || 0), 0);
    const totalCredit = rows.reduce((sum: number, row: any) => sum + (row.credit || 0), 0);
    return totalDebit === totalCredit;
  }

  createNewVoucher() {
    // A new voucher is always manual (editable)
    this.setVoucherState(false, false);

    // 1. Reset the header fields to the defaults of a new voucher
    this.voucherForm.reset({
      voucherId: 0,
      voucherCode: '',
      voucherDate: this.datePipe.transform(new Date(), 'dd-MM-yyyy'),
      voucherTypeId: 0,
      voucherStatusId: 1,
      totalAmount: 0,
      voucherDescription: '',
      voucherPeriodId: 1,
      reference: '',
      userId: ''
    });

    // 2. Wipe out the lines and start with two empty ones
    this.details.clear();
    this.addRow();
    this.addRow();

    // 5. Clear out the leftover text in the account search box!
    this.accountSearchCtrl.setValue('', { emitEvent: false });

    // 6. Reset your filtered dropdown list back to the full master list
    this.filteredAccounts = [...this.postable];
  }

  getAccountDisplayName(rowForm: FormGroup): string {
    const selectedId = rowForm.get('accountId')?.value;
    if (!selectedId) return ''; // Empty string if nothing is selected

    const account = this.accounts.find(a => a.accountId === selectedId);
    return account ? `${account.accountCode} - ${account.accountNameEn}` : '';
  }

  onDateSelected(event: any): void {
    const rawValue = event.target.value; // Returns "YYYY-MM-DD" from browser
    if (rawValue) {
      const selectedDate = new Date(rawValue);
      // Format it to DD/MM/YYYY layout
      const formattedDate = this.datePipe.transform(selectedDate, 'dd-MM-yyyy');
      // Update the visible form control
      this.voucherForm.get('voucherDate')?.setValue(formattedDate);
    }
  }

  initializeAccountSearch() {
    this.filteredAccounts = [...this.postable];
  }

  onAccountSearch(event: Event, control: AbstractControl): void {
    const inputElement = event.target as HTMLInputElement;
    const value = inputElement.value;
    const query = value.toLowerCase().trim();

    // 2. Explicitly cast it to a FormGroup inside the safe logic area
    const rowForm = control as FormGroup;

    // Find if what they typed matches a real account item
    const matchedAccount = this.postable.find(account =>
      `${account.accountCode} - ${account.accountNameEn}` === value
    );

    if (matchedAccount) {
      const accountIdControl = rowForm.get('accountId');
      if (accountIdControl) {
        accountIdControl.setValue(matchedAccount.accountId);
        accountIdControl.updateValueAndValidity();
      }
      return;
    }

    // If they cleared the field text out entirely
    if (!query) {
      this.filteredAccounts = [...this.postable];
      const accountIdControl = rowForm.get('accountId');
      if (accountIdControl) {
        accountIdControl.setValue(null);
        accountIdControl.updateValueAndValidity();
      }
      return;
    }

    // Keep filtering list based on matching keystrokes
    this.filteredAccounts = this.postable.filter(account =>
      (account.accountCode && account.accountCode.toLowerCase().includes(query)) ||
      (account.accountNameEn && account.accountNameEn.toLowerCase().includes(query)) ||
      (account.accountNameAr && account.accountNameAr.toLowerCase().includes(query))
    );
  }

  openSearchModal() {
    this.showSearchModal.set(true);
  }

  closeSearchModal() {
    this.showSearchModal.set(false);
    this.voucherSearchForm.reset({ voucherCode: '', voucherDescription: '', dateFrom: '', dateTo: '', isAuto: '', voucherTypeId: null, voucherPeriodId: null, reference: '' });
    this.searchResults = []; // Clear results when closing
  }

  executeSearch() {
    debugger;
    const criteria = this.voucherSearchForm.value;

    // 🔥 Call the service method we just wrote!
    this.voucherService.voucherSearch(criteria).subscribe({
      next: (results) => {
        // This populates the data grid overlay array in your popup template (receipt / payment vouchers: their own pages)
        this.searchResults = (results ?? []).filter(r => !CASH_VOUCHER_TYPE_IDS.includes(Number(r.voucherTypeId)));
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to retrieve matching voucher entries:', err);
      }
    });
  }

  loadSelectedVoucher(voucher: any) {
    console.log('Loading voucher into main form:', voucher);

    // 1. Fetch full details (header + rows) using the selected ID
    this.voucherService.getVoucherById(voucher.voucherId).subscribe({
      next: (fullVoucher) => {

        // 2. Patch top-level header fields directly
        // Adjust date format if your component is using custom string masks
        this.voucherForm.patchValue({
          voucherId: fullVoucher.voucherId,
          voucherCode: fullVoucher.voucherCode,
          // Keep the dd-MM-yyyy display format that submit() expects
          voucherDate: fullVoucher.voucherDate ? this.datePipe.transform(fullVoucher.voucherDate, 'dd-MM-yyyy') : '',
          voucherTypeId: fullVoucher.voucherTypeId,
          voucherStatusId: fullVoucher.voucherStatusId || 1,
          voucherDescription: fullVoucher.voucherDescription,
          voucherPeriodId: fullVoucher.voucherPeriodId || 1,
          reference: fullVoucher.reference ?? ''
        }, { emitEvent: false });

        // 3. Clear existing rows inside your 'details' array grid
        const detailsArray = this.voucherForm.get('details') as FormArray;
        detailsArray.clear();

        // 4. Loop through backend items and dynamically generate matching FormGroups
        if (fullVoucher.details && fullVoucher.details.length > 0) {
          fullVoucher.details.forEach((detail: any) => {

            // Same controls as addRow (the grid binds detailDescription)
            const rowGroup = this.fb.group({
              accountId: [detail.accountId, Validators.required],
              costCenterId: [detail.costCenterId || null],
              debit: [detail.debit || 0, [Validators.required, Validators.min(0)]],
              credit: [detail.credit || 0, [Validators.required, Validators.min(0)]],
              detailDescription: [detail.detailDescription || '']
            });

            detailsArray.push(rowGroup);
          });
        } else {
          // Fallback: If voucher has no lines, push a couple blank lines to keep UI usable
          this.addRow();
          this.addRow();
        }

        // 5. Automatic vouchers are read-only (after the rows exist, so they are locked too)
        this.setVoucherState(!!fullVoucher.isAuto, fullVoucher.voucherStatusId === VoucherStatusId.Cancelled,
          fullVoucher.voucherStatusId === VoucherStatusId.Posted);
        this.voucherForm.markAsPristine();

        // 6. Force UI refresh and close modal safely
        this.cdr.detectChanges();
        this.closeSearchModal();
      },
      error: (err) => {
        console.error('Failed to load full voucher document data:', err);
        // Optional: Add a user-facing toast alert notification here
      }
    });
  }

  get totalDebit(): number {
    const details = this.voucherForm.get('details')?.value || [];
    return details.reduce((sum: number, row: any) => sum + (parseFloat(row.debit) || 0), 0);
  }

  get totalCredit(): number {
    const details = this.voucherForm.get('details')?.value || [];
    return details.reduce((sum: number, row: any) => sum + (parseFloat(row.credit) || 0), 0);
  }

  // Method to calculate the sum and patch it to the totalAmount control
  private calculateTotalAmount(): void {
    const details = this.details.value || [];

    // Sum up all the values entered in the 'debit' columns
    const total = details.reduce((sum: number, current: any) => {
      const debitValue = Number(current.debit) || 0;
      return sum + debitValue;
    }, 0);

    const formattedTotal = total.toFixed(3);

    // Update the totalAmount control value safely
    this.voucherForm.patchValue({
      totalAmount: formattedTotal
    }, { emitEvent: false });

    // Explicitly tell Angular to run a rendering check 
    this.cdr.detectChanges();
  }

  private resetValidationAndRefresh(id: number, code: string): void {
    this.voucherForm.markAsPristine();
    this.voucherForm.markAsUntouched();
    this.voucherForm.patchValue({
      voucherId: id,
      voucherCode: code
    });
    this.cdr.detectChanges();
  }

  private handleApiError(err: any): void {
    console.error("Operation failed", err);
    if (err.error && err.error.errors) {
      console.error("Validation Failures:", err.error.errors);
      this.notice.say(this.transloco.translate('messages.validationErrors') + '\n' + JSON.stringify(err.error.errors, null, 2), 'warning');
    } else {
      this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
    }
  }

}