import { useState } from 'react';

// Images come from other websites and can disappear at any time.
export function ProductImage({ url, alt, className = 'h-12 w-12' }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const box = `${className} shrink-0 rounded-md border border-slate-200 bg-slate-100`;

  if (!url || failedUrl === url) {
    return (
      <span role="img" aria-label={`${alt} (no image)`} className={`${box} flex items-center justify-center text-center text-xs text-slate-500`}>
        No image
      </span>
    );
  }
  return (
    <img
      src={url} alt={alt} loading="lazy" referrerPolicy="no-referrer"
      onError={() => setFailedUrl(url)} className={`${box} object-cover`}
    />
  );
}
