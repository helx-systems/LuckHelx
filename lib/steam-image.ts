// Steam serves some case PNGs at full size with megabytes of metadata. Only a square size suffix
// makes the CDN re-encode them; the transparent bands it adds are cropped by object-fit in CSS.
const ORIGINAL = /^https:\/\/community\.akamai\.steamstatic\.com\/economy\/image\/[^/?#]+$/;

export function steamThumb(url: string): string {
  return ORIGINAL.test(url) ? `${url}/256fx256f` : url;
}
