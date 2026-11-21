import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ShopNavbar } from '../shop-navbar/shop-navbar';
import { Footer } from '../footer/footer';

// Every shop page: the shop's top bar, the page, the footer
@Component({
  selector: 'app-shop-layout',
  imports: [ShopNavbar, Footer, RouterOutlet],
  template: `
    <div class="min-h-screen flex flex-col bg-slate-50 text-slate-800">
      <app-shop-navbar />
      <main class="flex-1 max-w-7xl w-full mx-auto px-4">
        <router-outlet />
      </main>
      <app-footer />
    </div>
  `,
})
export class ShopLayout {}
