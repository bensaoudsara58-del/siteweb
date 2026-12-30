import React, { useState } from 'react';
import { sanitizeSafeUrl } from '../../utils/format.ts';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}

export const SafeImage: React.FC<SafeImageProps> = ({ src, alt, className = '', fallback }) => {
  const [failed, setFailed] = useState(false);
  const safeSrc = sanitizeSafeUrl(src);

  if (!safeSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
