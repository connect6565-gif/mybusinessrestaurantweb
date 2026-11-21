import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LotService } from '../../../core/services/Inventory/lotservice';
import { NoticeService } from '../../../core/services/notice/notice-service';

// The serials a line of a document that takes stock out chooses (sales invoice, transfer): the product's serials in
// stock at the location, ticked or scanned. One per unit, except the units there without a serial (stock from before
// tracking): saving checks the same. Mode "in" (a stock adjustment's gain): one new serial per unit, typed or scanned
// one per line.
//   <app-serial-picker [productId]="id" [locationId]="loc" [productName]="name" [units]="3" [selected]="serials"
//       [taken]="onOtherLines" [editable]="canEdit" (apply)="setSerials($event)" (closed)="picker.set(null)" />
@Component({
  selector: 'app-serial-picker',
  imports: [TranslocoDirective, DatePipe],
  templateUrl: './serial-picker.html',
})
export class SerialPicker implements OnInit {
  private readonly lots = inject(LotService);
  private readonly notice = inject(NoticeService);
  private readonly transloco = inject(TranslocoService);

  readonly productId = input.required<number>();
  readonly locationId = input.required<number>();
  readonly productName = input<string>('');
  readonly units = input<number>(0);
  readonly selected = input<string[]>([]);
  readonly taken = input<string[]>([]);          // chosen on the document's other lines
  readonly editable = input<boolean>(true);
  readonly mode = input<'out' | 'in'>('out');
  readonly apply = output<string[]>();
  readonly closed = output<void>();

  readonly loading = signal(true);
  readonly inStock = signal<{ serialNo: string; inSince: string | null }[]>([]);
  readonly unregistered = signal(0);
  readonly chosen = signal<string[]>([]);
  readonly search = signal('');

  // At least this many serials: the units less the units there without a serial
  readonly needed = computed(() => this.mode() === 'in' ? this.units() : Math.max(0, this.units() - this.unregistered()));
  readonly text = signal('');

  // The serials to show: in stock here, and the ones already chosen (a posted document's have left)
  readonly rows = computed(() => {
    const taken = new Set(this.taken());
    // Viewing (a posted document): only its serials
    const list = this.editable() ? this.inStock().filter(s => !taken.has(s.serialNo)) : [];
    const known = new Set(list.map(s => s.serialNo));
    for (const s of this.chosen()) if (!known.has(s)) list.unshift({ serialNo: s, inSince: null });
    const q = this.search().trim().toLowerCase();
    return q ? list.filter(s => s.serialNo.toLowerCase().includes(q)) : list;
  });

  ngOnInit(): void {
    this.chosen.set([...(this.selected() ?? [])]);
    if (this.mode() === 'in') {
      this.text.set(this.chosen().join('\n'));
      this.loading.set(false);
      return;
    }
    this.lots.serialsInStock(this.productId(), this.locationId()).subscribe({
      next: (r) => {
        this.inStock.set(r?.serials ?? []);
        this.unregistered.set(Number(r?.unregistered) || 0);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  isChosen(serial: string): boolean {
    return this.chosen().includes(serial);
  }

  toggle(serial: string): void {
    if (!this.editable()) return;
    if (this.isChosen(serial)) {
      this.chosen.update(list => list.filter(s => s !== serial));
      return;
    }
    if (this.chosen().length >= this.units()) {
      this.notice.say(this.transloco.translate('serials.picker.tooMany', { units: this.units() }), 'warning');
      return;
    }
    this.chosen.update(list => [...list, serial]);
  }

  // A scanned serial (Enter): ticked when it is in stock here
  scan(event: Event): void {
    event.preventDefault();
    const serial = this.search().trim();
    if (!serial) return;
    if (this.taken().includes(serial)) {
      this.notice.say(this.transloco.translate('serials.picker.onOtherLine', { serial }), 'warning');
    } else if (!this.inStock().some(s => s.serialNo === serial) && !this.isChosen(serial)) {
      this.notice.say(this.transloco.translate('serials.picker.notHere', { serial }), 'warning');
    } else if (!this.isChosen(serial)) {
      this.toggle(serial);
    }
    this.search.set('');
  }

  // Mode "in": one serial per line; the same serial once
  setText(value: string): void {
    this.text.set(value);
    const taken = new Set(this.taken());
    this.chosen.set([...new Set(value.split(/[\r\n,;\t]+/).map(s => s.trim()).filter(s => !!s && !taken.has(s)))]);
  }

  chooseOldest(): void {
    const taken = new Set([...this.taken(), ...this.chosen()]);
    const free = this.inStock().map(s => s.serialNo).filter(s => !taken.has(s));
    this.chosen.update(list => [...list, ...free.slice(0, Math.max(0, this.units() - list.length))]);
  }

  done(): void {
    const n = this.chosen().length;
    if (n > this.units()) {
      this.notice.say(this.transloco.translate('serials.picker.tooMany', { units: this.units() }), 'warning');
      return;
    }
    if (this.mode() === 'in' && n !== this.units()) {
      this.notice.say(this.transloco.translate('serials.picker.exact', { units: this.units(), count: n }), 'warning');
      return;
    }
    if (n < this.needed()) {
      this.notice.say(this.transloco.translate('serials.picker.tooFew', { needed: this.needed(), count: n }), 'warning');
      return;
    }
    this.apply.emit(this.chosen());
  }
}
