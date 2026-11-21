import { Component, inject, input } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

// The Back button, always the last of a page's toolbar. The toolbars follow one order:
//   add, save, print, post, cancel post, cancel, (delete), search, barcode, (the page's own buttons), back
// Back goes to the previous page of the app; opened directly (no page before it): to [to], else the start page.
//   <app-toolbar-back />   or   <app-toolbar-back to="/brandlist" />
@Component({
  selector: 'app-toolbar-back',
  imports: [TranslocoDirective],
  template: `<ng-container *transloco="let t">
    <button type="button" class="toolbar-btn" (click)="back()" [title]="t('common.back')">
      <i class="fa-solid fa-arrow-right-to-bracket flip-rtl"></i>
    </button>
  </ng-container>`,
  host: { class: 'contents' },
})
export class ToolbarBack {
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  readonly to = input<string | null>(null);

  back(): void {
    // The router numbers the navigations of this tab: more than one means there is a page of the app before this one
    const navigationId = (this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1;
    if (navigationId > 1) this.location.back();
    else this.router.navigateByUrl(this.to() || '/');
  }
}
