import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ShiftScope } from './shift-scope';
import { SearchOption, SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';

// Location, user and terminal dropdowns of the X Read / Z Read screens (searchable); a read is by user or by terminal
@Component({
  selector: 'app-shift-scope-picker',
  imports: [SearchSelect, SearchOptionsPipe, TranslocoDirective],
  templateUrl: './shift-scope-picker.html',
  host: { class: 'contents' },
})
export class ShiftScopePicker {
  private readonly transloco = inject(TranslocoService);
  readonly scopeRef = input.required<ShiftScope>({ alias: 'scope' });
  get scope(): ShiftScope { return this.scopeRef(); }

  // The users of the location; open (not yet Z-read) sales shown beside the name
  readonly cashierOptions = computed<SearchOption[]>(() => this.scopeRef().cashiers().map(c => ({
    id: c.userId,
    label: c.userName || c.userId,
    hint: c.openSales > 0 ? this.transloco.translate('shiftRead.openSales', { count: c.openSales }) : undefined,
  })));

  readonly terminalOptions = computed<SearchOption[]>(() => this.scopeRef().terminals().map(x => ({
    id: x.terminalId,
    label: `${x.code}${x.name ? ' - ' + x.name : ''}`,
    hint: x.openSales > 0 ? this.transloco.translate('shiftRead.openSales', { count: x.openSales }) : undefined,
  })));
}
