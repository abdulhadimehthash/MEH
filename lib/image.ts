export interface CompressedImagePair {
  fullBlob: Blob;
  thumbBlob: Blob;
  previewUrl: string;
  width: number;
  height: number;
}

const FULL_MAX_DIMENSION = 1600;
const FULL_JPEG_QUALITY = 0.8;
const THUMB_MAX_DIMENSION = 400;
const THUMB_JPEG_QUALITY = 0.7;

/**
 * Compresses an image file client-side into two JPEGs:
 * - fullBlob: max 1600px longest side, quality 0.8
 * - thumbBlob: max 400px longest side, quality 0.7
 */
export async function compressImage(file: File): Promise<CompressedImagePair> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImage(objectUrl);

    const fullSize = fitDimensions(
      img.naturalWidth,
      img.naturalHeight,
      FULL_MAX_DIMENSION
    );
    const fullBlob = await renderJpegBlob(img, fullSize.width, fullSize.height, FULL_JPEG_QUALITY);

    const thumbSize = fitDimensions(
      img.naturalWidth,
      img.naturalHeight,
      THUMB_MAX_DIMENSION
    );
    const thumbBlob = await renderJpegBlob(img, thumbSize.width, thumbSize.height, THUMB_JPEG_QUALITY);

    const previewUrl = URL.createObjectURL(thumbBlob);
    return {
      fullBlob,
      thumbBlob,
      previewUrl,
      width: fullSize.width,
      height: fullSize.height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function renderJpegBlob(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas context');
  }

  ctx.drawImage(img, 0, 0, width, height);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('Image compression failed'));
        }
      },
      'image/jpeg',
      quality
    );
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load selected image'));
    img.src = src;
  });
}

function fitDimensions(
  srcWidth: number,
  srcHeight: number,
  maxSide: number
): { width: number; height: number } {
  if (srcWidth <= maxSide && srcHeight <= maxSide) {
    return { width: srcWidth, height: srcHeight };
  }

  if (srcWidth >= srcHeight) {
    const ratio = maxSide / srcWidth;
    return { width: maxSide, height: Math.max(1, Math.round(srcHeight * ratio)) };
  }

  const ratio = maxSide / srcHeight;
  return { width: Math.max(1, Math.round(srcWidth * ratio)), height: maxSide };
}
