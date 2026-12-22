export const CHEER_PHOTO_MAX_SIDE = 640;
export const CHEER_PHOTO_JPEG_QUALITY = 0.78;

export function fitWithin(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { width: w, height: h };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("사진을 불러오지 못했습니다."));
    img.src = src;
  });
}

/** 고른 이미지 파일을 최대 변 maxSide 이하로 줄여 가벼운 JPEG Data URL로 만든다. */
export async function fileToCheerPhotoDataUrl(
  file: File,
  maxSide = CHEER_PHOTO_MAX_SIDE,
  quality = CHEER_PHOTO_JPEG_QUALITY,
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("이미지 파일만 추가할 수 있습니다.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const size = fitWithin(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxSide,
    );
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("사진을 변환하지 못했습니다.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(img, 0, 0, size.width, size.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
