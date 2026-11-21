// A picture address for [src]: a preview of a chosen file (blob:), a picture (data:image/png|jpeg|gif|webp|bmp),
// a web address or a path of this site. Anything else (javascript:, data:text/html, SVG with scripts ...) gives ''.
// Use this instead of DomSanitizer.bypassSecurityTrustUrl: Angular still sanitizes the result as usual.
export function safeImageUrl(url: string | null | undefined): string {
  const u = (url ?? '').trim();
  if (!u) return '';
  if (/^(blob:|https?:\/\/|\/(?!\/))/i.test(u)) return u;
  if (/^data:image\/(png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/=\s]*$/i.test(u)) return u;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u) && !u.startsWith('//')) return u;   // a relative path (images/...)
  return '';
}
