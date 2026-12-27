export interface ValidatedRasterImage {
  valid: boolean;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  extension?: 'png' | 'jpg' | 'webp';
  buffer?: Buffer;
  error?: string;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Inspects actual binary magic bytes to validate raster image uploads and
 * strictly blocks SVG, XML, HTML, and polyglot payloads (fixes CRIT-05).
 */
export function validateRasterImageDataUrl(
  dataUrl: string,
  maxBytes = MAX_UPLOAD_BYTES
): ValidatedRasterImage {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return { valid: false, error: 'Image must be a valid base64 data URL.' };
  }

  const match = /^data:([a-zA-Z0-9.+\/-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    return { valid: false, error: 'Invalid base64 image data URL format.' };
  }

  const declaredMime = match[1].toLowerCase();
  if (declaredMime.includes('svg') || declaredMime.includes('xml') || declaredMime.includes('html')) {
    return {
      valid: false,
      error: 'SVG, XML, and HTML uploads are prohibited for security reasons. Use PNG, JPEG, or WebP.',
    };
  }

  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
  if (!allowedMimes.has(declaredMime)) {
    return {
      valid: false,
      error: 'Only PNG, JPEG, and WebP raster images are permitted.',
    };
  }

  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length < 12) {
    return { valid: false, error: 'Uploaded image file is empty or truncated.' };
  }
  if (buffer.length > maxBytes) {
    return {
      valid: false,
      error: `Uploaded image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
    };
  }

  // Reject any payload whose header contains XML/SVG/script markup
  const asciiPrefix = buffer.subarray(0, 512).toString('utf8').toLowerCase();
  if (
    asciiPrefix.includes('<svg') ||
    asciiPrefix.includes('<script') ||
    asciiPrefix.includes('<?xml') ||
    asciiPrefix.includes('<!doctype')
  ) {
    return {
      valid: false,
      error: 'Disallowed markup signature detected in uploaded file.',
    };
  }

  // Binary magic-byte signature verification
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

  const isWebp =
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50;

  if (isPng) {
    return { valid: true, mimeType: 'image/png', extension: 'png', buffer };
  }
  if (isJpeg) {
    return { valid: true, mimeType: 'image/jpeg', extension: 'jpg', buffer };
  }
  if (isWebp) {
    return { valid: true, mimeType: 'image/webp', extension: 'webp', buffer };
  }

  return {
    valid: false,
    error: 'File content does not match a valid PNG, JPEG, or WebP image signature.',
  };
}
