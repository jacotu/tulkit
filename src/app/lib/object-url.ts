export const isObjectUrl = (value: string | null | undefined) => typeof value === 'string' && value.startsWith('blob:');

export const revokeObjectUrl = (value: string | null | undefined) => {
  if (!isObjectUrl(value) || typeof URL === 'undefined') return;
  URL.revokeObjectURL(value);
};

export const replaceManagedObjectUrl = (
  ref: { current: string | null },
  next: string | null,
) => {
  const previous = ref.current;
  ref.current = next;
  if (previous && previous !== next) {
    revokeObjectUrl(previous);
  }
};

export const clearManagedObjectUrl = (ref: { current: string | null }) => {
  replaceManagedObjectUrl(ref, null);
};

export const canvasToObjectUrl = (
  canvas: HTMLCanvasElement,
  type = 'image/png',
  quality?: number,
) => new Promise<string>((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (!blob) {
      reject(new Error('Could not encode canvas.'));
      return;
    }
    resolve(URL.createObjectURL(blob));
  }, type, quality);
});

export interface CanvasUrlResult {
  url: string;
  managed: boolean;
}

export const canvasToUrlWithFallback = async (
  canvas: HTMLCanvasElement,
  type = 'image/png',
  quality?: number,
): Promise<CanvasUrlResult> => {
  try {
    return {
      url: await canvasToObjectUrl(canvas, type, quality),
      managed: true,
    };
  } catch {
    return {
      url: canvas.toDataURL(type, quality),
      managed: false,
    };
  }
};
