import { environment } from '../../core/environments/environment';

// A file kept by the API (images/users/..., images/products/...) as a URL the browser can load;
// a full URL stays as it is, an empty path gives null.
export function apiFileUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return /^https?:\/\//i.test(path) ? path : `${environment.baseUrl}/${path.replace(/^\/+/, '')}`;
}
