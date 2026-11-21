import { inject, Injectable, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

export type NoticeKind = 'error' | 'warning' | 'success' | 'info';

export interface Notice {
  kind: NoticeKind;
  title: string;
  message?: string | null;
  items?: string[];               // a list under the message (e.g. what is missing)
  confirm?: boolean;              // two buttons: OK / Cancel
  okText?: string | null;         // default: OK (or Yes for a confirmation)
  cancelText?: string | null;
  danger?: boolean;               // a red OK button (delete ...)
}

interface OpenNotice extends Notice {
  resolve: (ok: boolean) => void;
}

// Where the focus was before the first message opened (the POS barcode box ...): it goes back there on closing,
// as it did after the browser's alert, so the next scan lands in the right place

// The back office's own messages instead of the browser's alert / confirm: a dialog shown by <app-notice-host>
// (app.html). One at a time; a second waits for the first to close.
//   await notice.show({ kind: 'warning', title: '...', items: ['...'] });
//   if (await notice.confirm({ title: 'Delete ...?', danger: true })) { ... }
@Injectable({ providedIn: 'root' })
export class NoticeService {
  private readonly transloco = inject(TranslocoService);
  private readonly queue: OpenNotice[] = [];
  private returnFocus: HTMLElement | null = null;

  // One text, as the browser's alert took: a warning / error under a general title, a success or note as the title
  say(text: string | null | undefined, kind: NoticeKind = 'warning'): Promise<void> {
    const body = text ?? '';
    if (kind === 'success' || kind === 'info') return this.show({ kind, title: body });
    return this.show({ kind, title: this.transloco.translate(kind === 'error' ? 'notice.errorTitle' : 'notice.warningTitle'), message: body });
  }

  // One question, as the browser's confirm took: true = Yes
  ask(question: string | null | undefined, options: { danger?: boolean; okText?: string | null } = {}): Promise<boolean> {
    return this.confirm({ title: question ?? '', danger: options.danger, okText: options.okText });
  }
  readonly current = signal<OpenNotice | null>(null);

  show(notice: Notice): Promise<void> {
    return this.open({ ...notice, confirm: false }).then(() => undefined);
  }

  error(title: string, message?: string | null, items?: string[]): Promise<void> {
    return this.show({ kind: 'error', title, message, items });
  }

  warning(title: string, message?: string | null, items?: string[]): Promise<void> {
    return this.show({ kind: 'warning', title, message, items });
  }

  success(title: string, message?: string | null): Promise<void> {
    return this.show({ kind: 'success', title, message });
  }

  confirm(notice: Omit<Notice, 'kind' | 'confirm'> & { kind?: NoticeKind }): Promise<boolean> {
    return this.open({ kind: notice.kind ?? (notice.danger ? 'error' : 'warning'), ...notice, confirm: true });
  }

  close(ok: boolean): void {
    const n = this.current();
    if (!n) return;
    const next = this.queue.shift() ?? null;
    this.current.set(next);
    if (!next) {
      const back = this.returnFocus;
      this.returnFocus = null;
      if (back?.isConnected) setTimeout(() => back.focus());
    }
    n.resolve(ok);
  }

  private open(notice: Notice): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      const n: OpenNotice = { ...notice, resolve };
      if (this.current()) {
        this.queue.push(n);
      } else {
        const active = document.activeElement;
        this.returnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
        this.current.set(n);
      }
    });
  }
}
