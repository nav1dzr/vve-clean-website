// Accept a candidate website only for an explicitly non-production build or local server.
export function mediaPreviewOrigin(value: string | undefined, allowPreview: boolean) {
  if (!allowPreview || !value) return '';
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local))
      || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error('Supply a website preview origin, such as http://127.0.0.1:8992 or an HTTPS preview hostname.');
  return url.origin;
}
