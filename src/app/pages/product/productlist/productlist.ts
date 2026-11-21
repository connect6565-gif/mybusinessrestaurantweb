import { Component, inject, ChangeDetectorRef, OnInit, DestroyRef, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Productservice } from '../../../core/services/product/productservice';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';
import { ProductDto } from '../../../shared/dto/product-dto';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
import { Pager } from '../../../shared/components/pager/pager';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// Management > Products: every product (one row each, in its base unit) with its barcode.
// The search matches the id, name, description and barcode as you type; a scanned barcode of a bigger unit
// (box, carton) that is not in the list is looked up by the API.
@Component({
  selector: 'app-productlist',
  imports: [ToolbarBack, RouterLink, CommonModule, FormsModule, TranslocoDirective, Pager],
  templateUrl: './productlist.html',
  styleUrl: './productlist.css',
})
export class Productlist implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  products: ProductDto[] = [];
  filteredProducts: ProductDto[] = [];
  private readonly productService = inject(Productservice)
  private cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userState = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  // Barcode labels of a product (its own page and permission)
  readonly canPrintLabels = this.userState.hasPermission(Permission.BarcodeLabels);
  searchTerm = '';
  searchSubject = new Subject<string>();

  // The products found, a page at a time (a new search starts at page 1)
  page = signal(1);
  pageSize = signal(25);
  get pagedProducts(): ProductDto[] {
    return this.filteredProducts.slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize());
  }

  ngOnInit(): void {
    this.productGetAll();
    this.searchSubject.pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(term => this.applySearch(term));
  }

  productGetAll() {
    this.productService.productGetAll().subscribe({
      next: (data) => {
        this.products = data;
        this.applySearch(this.searchTerm);
      },
      error: (err) => console.error(err)
    });
  }

  onSearchChange() {
    this.searchSubject.next(this.searchTerm);
  }

  // Every word typed must be in the id, code, name, description or barcode (Arabic letter forms folded)
  private applySearch(term: string): void {
    const words = normalize(term).split(' ').filter(Boolean);
    this.page.set(1);
    this.filteredProducts = words.length === 0
      ? this.products
      : this.products.filter(p => {
          const text = normalize(`${p.productId} ${p.productCode ?? ''} ${p.productName ?? ''} ${p.productDescription ?? ''} ${p.unitBarcode ?? ''} ${p.extraBarcodes ?? ''}`);
          return words.every(w => text.includes(w));
        });
    this.cdr.detectChanges();

    // Nothing found and it looks like a barcode: it may be the barcode of a bigger unit of a product
    const code = (term ?? '').trim();
    if (this.filteredProducts.length === 0 && /^[0-9A-Za-z-]{4,}$/.test(code)) {
      this.productService.productGetByBarcode({ barcode: code }).subscribe({
        next: (found) => {
          if (code !== (this.searchTerm ?? '').trim() || !found?.productId) return;   // typed on meanwhile
          this.filteredProducts = this.products.filter(p => p.productId === found.productId);
          this.cdr.detectChanges();
        },
        error: () => { /* not a barcode of any product: the list stays empty */ }
      });
    }
  }

  // The database refuses it while any transaction has the product, and says where it is used
  async deleteProduct(product: ProductDto) {
    if (!(await this.notice.ask(this.transloco.translate('product.confirmDelete', { name: product.productName }), { danger: true }))) return;
    this.productService.productDelete(product.productId).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('product.deleted'), 'success');
        this.productGetAll();
      },
      error: (err) => {
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}

// Lower case; Arabic letter variants folded (أ إ آ -> ا, ة -> ه, ى -> ي); extra spaces removed
function normalize(text: string): string {
  return (text ?? '')
    .toLocaleLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ً-ْ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
