export async function exportPng1x(imageData: ImageData, filename: string): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear canvas para exportar PNG 1x.');
  ctx.putImageData(imageData, 0, 0);
  await downloadCanvas(canvas, filename);
}

export async function exportPng3x(imageData: ImageData, filename: string): Promise<void> {
  const src = document.createElement('canvas');
  src.width = imageData.width;
  src.height = imageData.height;
  const sctx = src.getContext('2d');
  if (!sctx) throw new Error('No se pudo crear canvas fuente para PNG 3x.');
  sctx.putImageData(imageData, 0, 0);

  const canvas = document.createElement('canvas');
  canvas.width = imageData.width * 3;
  canvas.height = imageData.height * 3;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear canvas para exportar PNG 3x.');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  await downloadCanvas(canvas, filename);
}

function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('No se pudo generar el PNG.')); return; }
      const url = URL.createObjectURL(blob);
      triggerDownload(url, filename);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve();
    }, 'image/png');
  });
}

export function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/x-c;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
