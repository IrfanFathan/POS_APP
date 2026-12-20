export const PRODUCT_IMAGE_BUCKET = "product-images";
export const PRODUCT_IMAGE_PLACEHOLDER = "/images/product-placeholder.svg";
export const MAX_IMAGE_DIMENSION = 400;
export const MAX_IMAGE_BYTES = 100 * 1024; // 100 KB target limit
export const MAX_SOURCE_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB camera photo cap

const WEBP_QUALITY_STEPS = [0.82, 0.72, 0.6, 0.48, 0.36, 0.25] as const;

export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension = MAX_IMAGE_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    throw new RangeError("Image dimensions must be positive.");
  }

  if (width <= maxDimension && height <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }

  if (width >= height) {
    return {
      width: maxDimension,
      height: Math.max(1, Math.round((height / width) * maxDimension)),
    };
  }

  return {
    width: Math.max(1, Math.round((width / height) * maxDimension)),
    height: maxDimension,
  };
}

/**
 * Checks the RIFF....WEBP magic bytes header (bytes 0-3 = "RIFF", bytes 8-11 = "WEBP")
 * and verifies the first chunk FourCC is a valid WebP image chunk (VP8 , VP8L, or VP8X).
 */
export function isWebpMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 16) return false;
  const isRiffWebp =
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50; // P
  if (!isRiffWebp) return false;

  const isVp8 =
    bytes[12] === 0x56 && // V
    bytes[13] === 0x50 && // P
    bytes[14] === 0x38; // 8
  return (
    isVp8 &&
    (bytes[15] === 0x20 || // "VP8 "
      bytes[15] === 0x4c || // "VP8L"
      bytes[15] === 0x58) // "VP8X"
  );
}

/**
 * Verifies a storage object path strictly belongs to the given store and uses a UUID .webp filename.
 */
export function isStoreScopedImagePath(
  path: string | null | undefined,
  storeId: string,
): path is string {
  if (!path || !storeId) return false;
  if (path.includes("..") || path.includes("\\")) return false;
  const parts = path.split("/");
  if (parts.length !== 2) return false;
  const [folder, filename] = parts;
  if (folder !== storeId || !filename) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i.test(
    filename,
  );
}

function canvasToWebpBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, "image/webp", quality);
  });
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error("Could not read this image file."));
      element.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Resizes an image to fit within 400px and encodes it as WebP at <= 100 KB.
 */
export async function processProductImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a valid image file (JPG, PNG, or WebP).");
  }
  if (file.size === 0) {
    throw new Error("Selected image file is empty.");
  }
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error("Image is too large. Choose a photo under 10 MB.");
  }

  const decoded = await decodeImageSource(file);
  try {
    const target = computeTargetDimensions(
      decoded.width,
      decoded.height,
      MAX_IMAGE_DIMENSION,
    );

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not process image in this browser.");
    }

    // Fill background with white so transparent PNGs convert cleanly
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, target.width, target.height);
    context.drawImage(decoded.source, 0, 0, target.width, target.height);

    let bestBlob: Blob | null = null;
    for (const quality of WEBP_QUALITY_STEPS) {
      const blob = await canvasToWebpBlob(canvas, quality);
      if (!blob || blob.type !== "image/webp") {
        continue;
      }
      bestBlob = blob;
      if (blob.size <= MAX_IMAGE_BYTES) {
        return new File([blob], "product.webp", { type: "image/webp" });
      }
    }

    if (!bestBlob) {
      throw new Error("This browser could not convert the image to WebP.");
    }

    throw new Error("Could not compress image under 100 KB. Try another photo.");
  } finally {
    decoded.cleanup();
  }
}

