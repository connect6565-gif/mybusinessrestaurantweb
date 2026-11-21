import { Component, effect, ElementRef, HostListener, inject, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Shows the messages of NoticeService (placed once, in app.html): a centred card with an icon by kind,
// the title, the message and a list, and OK (or Yes / Cancel). Enter = OK, Escape = Cancel.
@Component({
  selector: 'app-notice-host',
  imports: [TranslocoDirective],
  templateUrl: './notice-host.html',
})
export class NoticeHost {
  readonly notices = inject(NoticeService);
  private readonly okButton = viewChild<ElementRef<HTMLButtonElement>>('ok');

  // The OK button takes the focus, so Enter closes it and a scanner's Enter does not reach the page behind
  private readonly focusOk = effect(() => {
    if (this.notices.current()) setTimeout(() => this.okButton()?.nativeElement.focus());
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.notices.current()) this.notices.close(false);
  }
}
