import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Productservice, ProductImportResult, ProductImportRow, ProductImportStatus } from '../../core/services/product/productservice';
import { Pager } from '../../shared/components/pager/pager';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

type RowFilter = 'all' | 'new' | 'exists' | 'problems' | 'created';

// Products > Import products: an Excel (.xlsx) or CSV file with the columns of the export, a row per unit
// (rows with the same product code, else the same name, are one product; factor 1 = its base unit).
//   1. Check: every row with what would happen (nothing saved). A barcode or product code already in the system
//      skips that product and is shown in red; a barcode twice in the file, an unknown category ... are errors.
//   2. Import: the products that passed are created, each on its own (one refused does not stop the others).
@Component({
  selector: 'app-productimport',
  imports: [ToolbarBack, Pager, PricePipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './productimport.html',
})
export class Productimport {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Productservice);
  private readonly transloco = inject(TranslocoService);

  file = signal<File | null>(null);
  dragging = signal(false);
  busy = signal<'check' | 'import' | 'template' | null>(null);
  result = signal<ProductImportResult | null>(null);
  filter = signal<RowFilter>('all');
  page = signal(1);
  pageSize = signal(50);

  readonly filtered = computed(() => {
    const rows = this.result()?.rows ?? [];
    switch (this.filter()) {
      case 'new': return rows.filter(r => r.status === 'new');
      case 'exists': return rows.filter(r => r.status === 'exists');
      case 'problems': return rows.filter(r => r.status === 'error' || r.status === 'duplicate' || r.status === 'skipped' || r.status === 'failed');
      case 'created': return rows.filter(r => r.status === 'created');
      default: return rows;
    }
  });
  readonly rows = computed(() => this.filtered().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly counts = computed(() => {
    const rows = this.result()?.rows ?? [];
    const n = (...s: ProductImportStatus[]) => rows.filter(r => s.includes(r.status)).length;
    return { all: rows.length, new: n('new'), exists: n('exists'), problems: n('error', 'duplicate', 'skipped', 'failed'), created: n('created') };
  });
  readonly canImport = computed(() => {
    const r = this.result();
    return !!this.file() && !!r && !r.imported && r.newProducts > 0 && !this.busy();
  });

  private lang(): string {
    return this.transloco.getActiveLang() === 'ar' ? 'ar' : 'en';
  }

  // ---- The file ----
  onFile(input: HTMLInputElement): void {
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (f) this.setFile(f);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const f = event.dataTransfer?.files?.[0];
    if (f) this.setFile(f);
  }

  private setFile(f: File): void {
    const ext = f.name.toLowerCase().split('.').pop();
    if (ext !== 'xlsx' && ext !== 'csv') {
      this.notice.say(this.transloco.translate(ext === 'xls' ? 'productImport.messages.oldXls' : 'productImport.messages.wrongType'), 'warning');
      return;
    }
    this.file.set(f);
    this.result.set(null);
    this.check();   // straight away: the user sees what is in it
  }

  clearFile(): void {
    this.file.set(null);
    this.result.set(null);
  }

  // ---- Check / import ----
  check(): void {
    const f = this.file();
    if (!f) return;
    this.busy.set('check');
    this.service.importProducts(f, this.lang(), false).subscribe({
      next: (r) => {
        this.busy.set(null);
        this.result.set(r);
        this.page.set(1);
        // The problems first, when there are any
        this.filter.set(r.errorProducts > 0 ? 'problems' : 'all');
        if (r.rowCount === 0) this.notice.say(this.transloco.translate('productImport.messages.noRows'), 'warning');
      },
      error: (err) => { this.busy.set(null); this.showError(err); }
    });
  }

  async runImport(): Promise<void> {
    const f = this.file();
    const r = this.result();
    if (!f || !r || !this.canImport()) return;
    const ok = await this.notice.confirm({
      kind: 'info',
      title: this.transloco.translate('productImport.messages.confirmTitle', { count: r.newProducts }),
      items: [
        ...(r.existingProducts ? [this.transloco.translate('productImport.messages.confirmExisting', { count: r.existingProducts })] : []),
        ...(r.errorProducts ? [this.transloco.translate('productImport.messages.confirmErrors', { count: r.errorProducts })] : []),
      ],
      okText: this.transloco.translate('productImport.import'),
    });
    if (!ok) return;
    this.busy.set('import');
    this.service.importProducts(f, this.lang(), true).subscribe({
      next: (res) => {
        this.busy.set(null);
        this.result.set(res);
        this.page.set(1);
        this.filter.set(res.failed > 0 ? 'problems' : 'created');
        if (res.failed > 0) {
          this.notice.show({ kind: 'warning', title: this.transloco.translate('productImport.messages.someFailed', { created: res.created, failed: res.failed }) });
        } else {
          this.notice.say(this.transloco.translate('productImport.messages.done', { count: res.created }), 'success');
        }
      },
      error: (err) => { this.busy.set(null); this.showError(err); }
    });
  }

  downloadTemplate(): void {
    this.busy.set('template');
    this.service.importTemplate(this.lang()).subscribe({
      next: (blob) => {
        this.busy.set(null);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = this.lang() === 'ar' ? 'products-import-ar.xlsx' : 'products-import.xlsx';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err) => { this.busy.set(null); this.showError(err); }
    });
  }

  setFilter(f: RowFilter): void {
    this.filter.set(f);
    this.page.set(1);
  }

  name(r: ProductImportRow): string {
    return (this.transloco.getActiveLang() === 'ar' ? (r.nameAr || r.nameEn) : (r.nameEn || r.nameAr)) ?? '';
  }

  // The barcode cell in red when it is the problem (already in the system, or twice in the file)
  barcodeProblem(r: ProductImportRow): boolean {
    return r.status === 'exists' || r.status === 'duplicate';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
