// Prints a small HTML document (a kitchen ticket, a bill before payment) without opening a tab: it is written
// into a hidden iframe and printed from there, the same way printPdf prints the receipts. The iframe is removed
// once the print dialog has taken its copy.
export function printHtml(title: string, body: string, options: { rtl?: boolean; widthMm?: number } = {}): void {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.visibility = 'hidden';
  document.body.appendChild(frame);

  const width = options.widthMm ?? 80;
  const doc = frame.contentWindow?.document;
  if (!doc) { frame.remove(); return; }
  doc.open();
  doc.write(`<!doctype html><html dir="${options.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { size: ${width}mm auto; margin: 3mm; }
  body { font-family: Arial, Tahoma, sans-serif; font-size: 13px; margin: 0; width: ${width - 6}mm; color: #000; }
  h1 { font-size: 18px; margin: 0 0 4px; text-align: center; }
  h2 { font-size: 15px; margin: 2px 0; text-align: center; }
  .muted { font-size: 11px; text-align: center; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  td { padding: 2px 0; vertical-align: top; }
  td.qty { width: 12mm; font-weight: bold; font-size: 15px; }
  td.amount { text-align: end; white-space: nowrap; }
  .item { font-size: 15px; font-weight: bold; }
  .note { font-size: 12px; font-style: italic; }
  .void { text-decoration: line-through; }
  .void-banner { border: 2px solid #000; text-align: center; font-weight: bold; font-size: 16px; margin: 4px 0; }
  .sep { border-top: 1px dashed #000; margin: 4px 0; }
  .total td { font-weight: bold; font-size: 15px; }
</style></head><body>${body}</body></html>`);
  doc.close();

  setTimeout(() => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch { /* nothing to print with */ }
  }, 200);
  setTimeout(() => frame.remove(), 60_000);
}

export function escapeHtml(text: string | null | undefined): string {
  return (text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
