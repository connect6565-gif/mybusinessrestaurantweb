import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { PricePipe } from '@shared/pipes/price.pipe';
import { ProductDto } from '@shared/dto/product-dto';
import { ShopCatalog } from './catalog';

// One product in a grid or a row: the picture (the discount on it), the category, the name, the price (the price
// before when it is on offer) and the cart button, which turns into - n + once it is in the cart
@Component({
  selector: 'app-product-card',
  imports: [RouterLink, TranslocoDirective, PricePipe],
  template: `
<ng-container *transloco="let t">
@let p = product();
<div class="group h-full bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 hover:shadow-lg transition-all duration-200 flex flex-col overflow-hidden">
    <a [routerLink]="['/productdetails', p.productId]" class="relative block aspect-square bg-slate-50 overflow-hidden">
        @if (catalog.imageUrl(p.imageCover); as img) {
        <img [src]="img" [alt]="p.productName" loading="lazy"
            class="absolute inset-0 w-full h-full object-contain p-5 transition-transform duration-500 group-hover:scale-105" />
        } @else {
        <span class="absolute inset-0 flex items-center justify-center text-slate-300"><i class="fa-regular fa-image text-4xl"></i></span>
        }
        @if (discount() > 0) {
        <span class="absolute top-3 start-3 bg-rose-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-md">-{{ discount() }}%</span>
        }
    </a>
    <div class="p-3.5 flex flex-col grow gap-1">
        @if (catalog.categoryName(p.categoryId); as cat) {
        <span class="text-[11px] uppercase tracking-wide text-slate-400 truncate">{{ cat }}</span>
        }
        <a [routerLink]="['/productdetails', p.productId]"
            class="text-sm font-medium text-slate-800 leading-snug line-clamp-2 min-h-[2.5rem] hover:text-indigo-700">{{ p.productName }}</a>
        @if ((p.ratingsQuantity ?? 0) > 0) {
        <div class="flex items-center gap-1 text-xs text-slate-500">
            <i class="fa-solid fa-star text-amber-400"></i>{{ p.ratingsAverage }} <span>({{ p.ratingsQuantity }})</span>
        </div>
        }
        <div class="mt-auto pt-1 flex items-baseline flex-wrap gap-x-2">
            <span class="text-lg font-bold" [class.text-slate-900]="!discount()" [class.text-rose-600]="discount() > 0">
                {{ p.unitSell | price }} <span class="text-xs font-medium">{{ t('common.currency') }}</span>@if (p.isWeighed) {<span class="text-xs font-medium"> / {{ t('shop.kg') }}</span>}
            </span>
            @if (discount() > 0) { <span class="text-xs text-slate-400 line-through">{{ p.regularPrice | price }}</span> }
        </div>
        @if (inCart() > 0) {
        <div class="mt-2 h-10 flex items-center justify-between rounded-xl border border-indigo-600 overflow-hidden">
            <button type="button" (click)="catalog.change(p.productId, -1)" class="h-full px-4 text-indigo-700 hover:bg-indigo-50" [attr.aria-label]="t('cart.decrease')"><i class="fas fa-minus text-xs"></i></button>
            <span class="font-bold text-slate-800">{{ inCart() }}</span>
            <button type="button" (click)="catalog.change(p.productId, 1)" class="h-full px-4 text-indigo-700 hover:bg-indigo-50" [attr.aria-label]="t('cart.increase')"><i class="fas fa-plus text-xs"></i></button>
        </div>
        } @else {
        <button type="button" (click)="catalog.add(p)"
            class="mt-2 h-10 w-full rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2">
            @if (p.isVariantModel) { {{ t('shop.chooseOptions') }} } @else { <i class="fa-solid fa-cart-plus"></i>{{ t('home.addToCart') }} }
        </button>
        }
    </div>
</div>
</ng-container>
  `,
})
export class ProductCard {
  readonly catalog = inject(ShopCatalog);
  readonly product = input.required<ProductDto>();
  readonly discount = computed(() => this.catalog.discountPercent(this.product()));
  readonly inCart = computed(() => this.catalog.quantityInCart(this.product().productId));
}
