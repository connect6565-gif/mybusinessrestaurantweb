import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SupplierType } from '../../../shared/interfaces/supplier-type';
import { SupplierStatus } from '../../../shared/interfaces/supplier-status';
import { CommonModule } from '@angular/common';
import { SupplierAccountOption } from '../../../shared/interfaces/supplier';
import { LanguageService } from '../../../core/i18n/languageservice';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { atLeastOne } from '../../../shared/validators/at-least-one';
import { RecordId } from '../../../shared/components/record-id/record-id';

import { NoticeService } from '../../../core/services/notice/notice-service';
@Component({
  selector: 'app-supplier',
  imports: [RecordId, FormsModule, CommonModule, ReactiveFormsModule, RouterLink, TranslocoDirective, SearchSelect],
  templateUrl: './supplier.html',
  styleUrl: './supplier.css',
})
export class Supplier implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly supplierService = inject(Supplierservice)
  private formBuilder = inject(FormBuilder);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  // Accounts the supplier can be linked to, split for the dropdown
  supplierAccounts = signal<SupplierAccountOption[]>([]);
  otherAccounts = signal<SupplierAccountOption[]>([]);
  accountsFailed = signal(false);
  // The supplier on screen (0 = new); decides which accounts count as taken by another supplier
  currentSupplierId = signal(0);

  // The searchable account list: type part of the code or the name (English or Arabic)
  readonly accountOptions = computed<SearchOption[]>(() => {
    this.language.current();   // rebuild the labels when the language changes
    const toOption = (a: SupplierAccountOption, group: string): SearchOption => {
      const taken = !!a.linkedSupplierId && a.linkedSupplierId !== this.currentSupplierId();
      return {
        id: a.accountId,
        label: this.accountLabel(a),
        searchText: `${a.accountNameEn ?? ''} ${a.accountNameAr ?? ''}`,
        group,
        disabled: taken,
        hint: taken ? this.transloco.translate('supplier.linkedTo', { name: a.linkedSupplierName }) : undefined
      };
    };
    return [
      ...this.supplierAccounts().map(a => toOption(a, this.transloco.translate('supplier.supplierAccounts'))),
      ...this.otherAccounts().map(a => toOption(a, this.transloco.translate('supplier.otherAccounts')))
    ];
  });
  isSaving = signal(false);
  supplierStatus: SupplierStatus[] = [];
  supplierTypes: SupplierType[] = [];
  isEditMode = signal(false);
  supplier: Supplier | null = null;

  supplierForm = this.formBuilder.nonNullable.group({
    supplierId: [0],
    supplierCode: ['', Validators.required],
    supplierNameEn: [''],
    supplierNameAr: [''],
    discountPercent: [0],
    supplierEmail: ['', Validators.email],
    supplierPhone: [''],
    supplierAddress: [''],
    // 0 is the "Select ..." entry: not a choice
    supplierStatusId: [0, [Validators.required, Validators.min(1)]],
    supplierTypeId: [0, [Validators.required, Validators.min(1)]],
    accountId: [null as number | null],
  }, { validators: atLeastOne('supplierNameEn', 'supplierNameAr') });   // the name in English, Arabic or both


  ngOnInit(): void {
    this.getSupplierStatus();
    this.getSupplierTypes();
    this.loadAccountOptions();
    const id = Number(this.activatedRoute.snapshot.paramMap.get('id'));
    if (id) {
      this.isEditMode = signal(true);
      this.getSupplierById(id);
    }
  }

  onSubmit() {
    if (this.supplierForm.invalid) {
      // Mark the fields red and say what is missing, instead of doing nothing
      this.supplierForm.markAllAsTouched();
      const f = this.supplierForm;
      const missing: string[] = [];
      if (f.get('supplierCode')?.invalid) missing.push(this.transloco.translate('supplier.codeRequired'));
      if (f.hasError('atLeastOne')) missing.push(this.transloco.translate('supplier.nameRequired'));
      if (f.get('supplierStatusId')?.invalid) missing.push(this.transloco.translate('supplier.messages.statusRequired'));
      if (f.get('supplierTypeId')?.invalid) missing.push(this.transloco.translate('supplier.messages.typeRequired'));
      if (f.get('supplierEmail')?.invalid) missing.push(this.transloco.translate('supplier.messages.emailInvalid'));
      this.notice.say(missing.length ? missing.join('\n') : this.transloco.translate('supplier.messages.checkFields'), 'warning');
      return;
    }
    if (this.isEditMode()) {
      this.updateSupplier();
    }
    else {
      this.addSupplier();
    }
  }

  onResetForm(): void {
    this.supplierForm.reset({
      supplierId: 0,
      supplierCode: '',
      supplierNameEn: '',
      supplierNameAr: '',
      discountPercent: 0,
      supplierEmail: '',
      supplierPhone: '',
      supplierAddress: '',
      supplierStatusId: 0,
      supplierTypeId: 0,
      accountId: null,
    });
    this.isEditMode = signal(false);
    this.supplier = null;
    this.currentSupplierId.set(0);
  }

  getSupplierById(id: number): void {
    this.supplierService.getSupplier(id).subscribe({
      next: (res) => {
        console.log('Supplier fetched successfully:', res);
        this.currentSupplierId.set(res.supplierId);
        this.supplierForm.patchValue({
          supplierId: res.supplierId,
          supplierCode: res.supplierCode,
          // Before the database has both names, the current name is the English one
          supplierNameEn: res.supplierNameEn ?? (res.supplierNameAr ? '' : res.supplierName ?? ''),
          supplierNameAr: res.supplierNameAr ?? '',
          discountPercent: res.discountPercent,
          supplierEmail: res.supplierEmail,
          supplierPhone: res.supplierPhone,
          supplierAddress: res.supplierAddress,
          supplierStatusId: res.supplierStatusId,
          supplierTypeId: res.supplierTypeId,
          accountId: res.accountId ?? null
        });
      },
      error: (error) => {
        console.error('Error fetching supplier:', error);

      }
    });
  }

  loadAccountOptions(): void {
    this.supplierService.getAccountOptions().subscribe({
      next: (list) => {
        this.accountsFailed.set(false);
        this.supplierAccounts.set(list.filter(a => a.accountTypeId === 3));
        this.otherAccounts.set(list.filter(a => a.accountTypeId !== 3));
      },
      error: (error) => {
        // Shown under the dropdown, so an empty list is not mistaken for "no accounts"
        console.error('Error fetching accounts:', error);
        this.accountsFailed.set(true);
      }
    });
  }

  accountLabel(account: SupplierAccountOption): string {
    const name = this.language.current() === 'ar'
      ? (account.accountNameAr || account.accountNameEn)
      : (account.accountNameEn || account.accountNameAr);
    return `${account.accountCode ?? ''} - ${name ?? ''}`;
  }

  getSupplierStatus(): void {
    this.supplierService.getSupplierStatus().subscribe({
      next: (res) => {
        this.supplierStatus = res;
      },
      error: (error) => {
        console.error('Error fetching supplier status:', error);
      }
    });
  }

  getSupplierTypes(): void {
    this.supplierService.getSupplierTypes().subscribe({
      next: (res) => {
        this.supplierTypes = res;
      },
      error: (error) => {
        console.error('Error fetching supplier types:', error);
      }
    });
  }

  addSupplier(): void {

    if (this.supplierForm.invalid) {
      this.supplierForm.markAllAsTouched();
      return;
    }

    const payload = this.supplierForm.getRawValue();
    this.isSaving.set(true);
    this.supplierService.addSupplier(payload).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        // Stay on the new supplier, so a second save updates it instead of adding another
        this.supplierForm.patchValue({ supplierId: res.supplierId });
        this.currentSupplierId.set(res.supplierId);
        this.isEditMode.set(true);
        this.loadAccountOptions();
        this.notice.say(this.transloco.translate('supplier.messages.saved'), 'success');
      },
      error: (error) => {
        this.isSaving.set(false);
        this.showError(error);
      }
    });
  }

  updateSupplier(): void {

    if (this.supplierForm.invalid) {
      this.supplierForm.markAllAsTouched();
      return;
    }
    const payLoad = this.supplierForm.getRawValue();
    this.isSaving.set(true);
    this.supplierService.updateSupplier(payLoad).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.loadAccountOptions();
        this.notice.say(this.transloco.translate('supplier.messages.saved'), 'success');
      },
      error: (error) => {
        this.isSaving.set(false);
        this.showError(error);
      }
    });

  }

  private showError(error: any): void {
    if (error.status === 403) return; // already reported by the interceptor
    // e.g. "This account is already linked to the supplier ..."
    this.notice.say(error.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }

}