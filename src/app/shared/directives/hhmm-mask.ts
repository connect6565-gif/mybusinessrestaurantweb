import { Directive, ElementRef, inject, output } from '@angular/core';
import { durationToMinutes, maskHhmm, minutesToHhmm } from '../utils/hhmm';

// A text box with the mask 00:00 (hours:minutes): the digits typed fill it from the right (230 -> 02:30), Backspace
// takes the last one off. The box is selected when entered, so typing starts it again. A pasted 2:30 is kept as it is.
//   <input appHhmmMask [value]="x" (hhmmChange)="x = $event">
@Directive({
  selector: 'input[appHhmmMask]',
  host: {
    type: 'text', inputmode: 'numeric', autocomplete: 'off', dir: 'ltr', placeholder: '00:00',
    '(focus)': 'select()', '(input)': 'typed()', '(paste)': 'pasted($event)',
  },
})
export class HhmmMask {
  readonly hhmmChange = output<string>();
  private readonly box = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  select(): void {
    // after the click that entered it has placed the caret
    setTimeout(() => { if (document.activeElement === this.box) this.box.select(); });
  }

  typed(): void {
    this.show(maskHhmm(this.box.value));
  }

  pasted(event: ClipboardEvent): void {
    const minutes = durationToMinutes(event.clipboardData?.getData('text'));
    event.preventDefault();
    if (minutes !== null) this.show(minutesToHhmm(minutes));
  }

  private show(text: string): void {
    this.box.value = text;
    this.box.setSelectionRange(text.length, text.length);
    this.hhmmChange.emit(text);
  }
}
