export interface CompressedImage {
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;

/**
 * Compresses an image file client-side to a JPEG with a maximum longest side
 * of 1600px and ~0.8 quality to conserve storage.
 */
export async function compressImage(file: File): Promise<CompressedImage> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImage(objectUrl);
    const { width, height } = fitDimensions(img.naturalWidth, img.naturalHeight, MAX_DIMENSION);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize image canvas context');
    }

    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error('Image compression failed'));
          }
        },
        'image/jpeg',
        JPEG_QUALITY
      );
    });

    const previewUrl = URL.createObjectURL(blob);
    return { blob, previewUrl, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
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
