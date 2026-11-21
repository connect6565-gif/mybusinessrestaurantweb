import { Component, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { Supplier } from '../../../shared/interfaces/supplier';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/i18n/languageservice';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
@Component({
  selector: 'app-supplierlist',
  imports: [ToolbarBack, RouterLink, CommonModule, FormsModule, TranslocoDirective],
  templateUrl: './supplierlist.html',
  styleUrl: './supplierlist.css',
})
export class Supplierlist implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  suppliers: Supplier[] = [];
  private readonly supplierService = inject(Supplierservice)
  private cdr = inject(ChangeDetectorRef);
  private readonly language = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  // "code - name" of the linked account, in the selected language
  accountLabel(supplier: Supplier): string {
    if (!supplier.accountId) return '—';
    const name = this.language.current() === 'ar'
      ? (supplier.accountNameAr || supplier.accountNameEn)
      : (supplier.accountNameEn || supplier.accountNameAr);
    return `${supplier.accountCode ?? ''} - ${name ?? ''}`;
  }

  ngOnInit(): void {
    this.loadSuppliers();
  }

  loadSuppliers(): void {
    this.supplierService.getSuppliers().subscribe({
      next: (res) => {
        this.suppliers = res;
        this.cdr.detectChanges(); // Trigger change detection
      },
      error: (error) => {
        console.error('Error fetching suppliers:', error);
      }
    });
  }

  // The database refuses it while a receiving, supplier return or purchase order has the supplier, and says which
  async deleteSupplier(supplier: Supplier): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('supplier.confirmDelete', { name: supplier.supplierName }), { danger: true }))) return;
    this.supplierService.deleteSupplier(supplier.supplierId).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('supplier.deleted'), 'success');
        this.loadSuppliers();
      },
      error: (err) => {
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

}
