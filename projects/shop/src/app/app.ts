import { Component, inject, OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Dir } from '@angular/cdk/bidi';
import { UserStateService } from '@core/services/auth/user-state-service';
import { LanguageService } from '@core/i18n/languageservice';

// The shop (e-commerce) app: catalogue, cart, checkout and the customer's account.
// The back office is a separate app (src/); both use the same API.
@Component({
  selector: 'app-shop-root',
  imports: [RouterOutlet, Dir],
  template: `<div [dir]="language.dir()"><router-outlet /></div>`,
})
export class ShopApp implements OnInit {
  private readonly userState = inject(UserStateService);
  protected readonly language = inject(LanguageService);

  ngOnInit(): void {
    // A customer still signed in (the session cookie) is restored on reload. Unlike the back office,
    // nobody is sent to the sign-in page: browsing the shop needs no account.
    this.userState.ensureSession().subscribe();
  }
}
