import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormArray, FormGroup } from '@angular/forms';
import { TranslocoService } from '@jsverse/transloco';
import { NoticeService } from '@core/services/notice/notice-service';

// What is missing or not valid on a reactive form, one line per field, for the warning shown on Save:
//   if (this.form.invalid) { showFormProblems(this.notice, this.transloco, this.form, LABELS); return; }
// labels: control name -> a translation key (or a plain text); a control without one gets its name in words.
// Lines of a FormArray (a document's items) are named "Line 2: Quantity must be greater than 0."
export type FieldLabels = Record<string, string>;

const MAX_ITEMS = 12;

export function formProblems(form: AbstractControl, labels: FieldLabels, i18n: TranslocoService): string[] {
  const out: string[] = [];
  collect(form, { ...pageLabels(), ...labels }, i18n, '', out, choiceFields());
  return [...new Set(out)];
}

// The labels the page shows for its fields, in the language on screen: the <label> of the box
// (wrapping it, or the field's own label in its container), or the column header for a box in a table.
// Read when Save is pressed, so a page needs no list of its own.
export function pageLabels(root: ParentNode = document): FieldLabels {
  const out: FieldLabels = {};
  root.querySelectorAll<HTMLElement>('[formcontrolname]').forEach(el => {
    const name = el.getAttribute('formcontrolname')!;
    if (out[name]) return;
    const t = labelOf(el);
    if (t) out[name] = t;
  });
  return out;
}

// Fields picked from a list (a dropdown, a search box of choices): "Status: choose one." instead of
// "Status must be at least 1." for the empty choice (0 / null)
function choiceFields(root: ParentNode = document): Set<string> {
  const out = new Set<string>();
  root.querySelectorAll<HTMLElement>('[formcontrolname]').forEach(el => {
    if (el.tagName === 'SELECT' || el.tagName.includes('-') || el.hasAttribute('list')) out.add(el.getAttribute('formcontrolname')!);
  });
  return out;
}

function labelOf(el: HTMLElement): string {
  if (el.id) {
    const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (l) return clean(l);
  }
  const wrap = el.closest('label');
  if (wrap) return clean(wrap);
  const cell = el.closest('td');
  if (cell) {
    const table = cell.closest('table');
    const th = table?.querySelectorAll('thead th')[(cell as HTMLTableCellElement).cellIndex];
    return th ? clean(th) : '';
  }
  // The nearest container holding only this field and a label
  let box = el.parentElement;
  for (let i = 0; i < 4 && box; i++, box = box.parentElement) {
    const fields = box.querySelectorAll('[formcontrolname]');
    if (fields.length > 1) break;
    const l = box.querySelector('label, .form-label');
    if (l) return clean(l);
  }
  return '';
}

function clean(l: Element): string {
  const c = l.cloneNode(true) as HTMLElement;
  c.querySelectorAll('input, select, textarea, button, small, p, .text-xs, [class*="hint"], [class*="help"]').forEach(x => x.remove());
  const t = (c.textContent ?? '').replace(/\s+/g, ' ').replace(/[*:：]\s*$/, '').replace(/\*/g, '').trim();
  return t.length > 60 ? '' : t;
}

// Marks the fields red and shows what to fix (the general text when nothing can be named)
export function showFormProblems(notice: NoticeService, i18n: TranslocoService, form: AbstractControl,
                                 labels: FieldLabels = {}, extra: string[] = []): Promise<void> {
  form.markAllAsTouched();
  return showProblems(notice, i18n, [...new Set([...extra, ...formProblems(form, labels, i18n)])]);
}

export function showProblems(notice: NoticeService, i18n: TranslocoService, problems: string[]): Promise<void> {
  const items = problems.slice(0, MAX_ITEMS);
  if (problems.length > MAX_ITEMS) items.push(i18n.translate('formProblems.more', { count: problems.length - MAX_ITEMS }));
  return notice.warning(i18n.translate('formProblems.title'),
    items.length ? null : i18n.translate('formProblems.general'), items.length ? items : undefined);
}

// An API refusal as a message: { message } / { message, errors } (input checks, model validation, business rules)
// or a ProblemDetails { title, errors: { field: [text] } }. Returns the lines to show, or null when there is no detail.
export function apiProblems(err: unknown): { message: string; items: string[] } | null {
  if (!(err instanceof HttpErrorResponse)) return null;
  const body = err.error;
  if (!body || typeof body !== 'object') return typeof body === 'string' && body.trim() && body.length < 500 ? { message: body, items: [] } : null;
  const items: string[] = [];
  if (body.errors && typeof body.errors === 'object') {
    for (const v of Object.values(body.errors as Record<string, unknown>)) {
      if (Array.isArray(v)) v.forEach(x => typeof x === 'string' && items.push(x));
      else if (typeof v === 'string') items.push(v);
    }
  }
  const message = typeof body.message === 'string' ? body.message : '';
  if (!message && !items.length) return null;
  // The message already lists the fields (one per line): no list under it
  const lines = message.split('\n').filter((l: string) => l.trim());
  if (lines.length > 1 || (items.length <= 1 && message)) return { message: lines.length > 1 ? '' : message, items: lines.length > 1 ? lines : [] };
  return { message, items: [...new Set(items)] };
}

// Shows an API refusal with what was wrong; false when the answer had no detail (show the page's own text)
export function showApiProblems(notice: NoticeService, i18n: TranslocoService, err: unknown): boolean {
  const p = apiProblems(err);
  if (!p) return false;
  if (p.items.length) notice.warning(p.message || i18n.translate('formProblems.title'), null, p.items);
  else notice.say(p.message, 'warning');
  return true;
}

function collect(c: AbstractControl, labels: FieldLabels, i18n: TranslocoService, prefix: string, out: string[], choice: Set<string>): void {
  if (c.disabled || c.valid) return;
  if (c instanceof FormArray) {
    c.controls.forEach((row, i) => collect(row, labels, i18n, i18n.translate('formProblems.line', { n: i + 1 }), out, choice));
    groupErrors(c, prefix, i18n, out);
    return;
  }
  if (c instanceof FormGroup) {
    for (const [name, child] of Object.entries(c.controls)) {
      if (child instanceof FormGroup || child instanceof FormArray) collect(child, labels, i18n, prefix, out, choice);
      else if (child.enabled && child.invalid) out.push(prefix + text(label(name, labels, i18n), child, i18n, choice.has(name)));
    }
    groupErrors(c, prefix, i18n, out);
    return;
  }
  if (c.invalid) out.push(prefix + text('', c, i18n, false));
}

// Errors of a group itself (a cross-field rule): its message when the error carries one ({ key: 'text' })
function groupErrors(c: AbstractControl, prefix: string, i18n: TranslocoService, out: string[]): void {
  for (const [key, value] of Object.entries(c.errors ?? {})) {
    if (typeof value === 'string') out.push(prefix + value);
    else {
      const k = 'formProblems.rules.' + key;
      const t = i18n.translate(k);
      out.push(prefix + (t !== k ? t : i18n.translate('formProblems.general')));
    }
  }
}

function text(field: string, c: AbstractControl, i18n: TranslocoService, isChoice: boolean): string {
  const e = c.errors ?? {};
  const f = { field: field || i18n.translate('formProblems.thisField') };
  const empty = c.value === null || c.value === undefined || c.value === '' || c.value === 0 || c.value === '0';
  if (isChoice && empty && (e['required'] || e['min'])) return i18n.translate('formProblems.choose', f);
  if (e['required']) return i18n.translate('formProblems.required', f);
  if (e['min']) return i18n.translate('formProblems.min', { ...f, min: e['min'].min });
  if (e['max']) return i18n.translate('formProblems.max', { ...f, max: e['max'].max });
  if (e['minlength']) return i18n.translate('formProblems.minlength', { ...f, n: e['minlength'].requiredLength });
  if (e['maxlength']) return i18n.translate('formProblems.maxlength', { ...f, n: e['maxlength'].requiredLength });
  if (e['email']) return i18n.translate('formProblems.email', f);
  const own = Object.values(e).find(v => typeof v === 'string');
  if (own) return `${f.field}: ${own}`;
  return i18n.translate('formProblems.invalid', f);
}

function label(name: string, labels: FieldLabels, i18n: TranslocoService): string {
  const l = labels[name];
  if (l) return l.includes('.') && !l.includes(' ') ? i18n.translate(l) : l;
  // productNameEn -> "Product name (English)"; locationId -> "Location"
  let n = name;
  let suffix = '';
  if (/[a-z]Ar$/.test(n)) { suffix = ' (' + i18n.translate('formProblems.arabic') + ')'; n = n.slice(0, -2); }
  else if (/[a-z]En$/.test(n)) { suffix = ' (' + i18n.translate('formProblems.english') + ')'; n = n.slice(0, -2); }
  n = n.replace(/Id$/, '');
  const words = n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1) + suffix;
}
