// Sends a PDF straight to the browser's print dialog, without opening a tab
// (used for POS receipts right after an order is saved, when a pop-up would be blocked).
// The PDF is loaded into a hidden iframe and printed from there; the iframe is
// removed a while later, once the print dialog has taken its copy.
export function printPdf(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.style.visibility = 'hidden';
  frame.src = url;

  frame.onload = () => {
    // Give the PDF viewer a moment to render before asking it to print
    setTimeout(() => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        // The browser cannot print a PDF from a frame: show it instead
        window.open(url, '_blank');
      }
    }, 300);
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 120_000);
  };

  document.body.appendChild(frame);
}
