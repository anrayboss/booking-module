/**
 * 純前端零依賴 SVG → 高清 PNG Blob 匯出工具
 * 支援單張 SVG（如 2D 本命圖）或「外圈曼陀羅 SVG + 中央人體圖 SVG」合成匯出，
 * 供「Notion 存檔」直接上傳至 Supabase Storage 並寫入 Notion Page Body。
 */

function loadSvgAsImage(svgEl: SVGSVGElement): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serialized = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function svgElementToPngBlob(
  svgEl: SVGSVGElement,
  options?: { width?: number; height?: number; bg?: string }
): Promise<Blob> {
  const vb = svgEl.viewBox?.baseVal;
  const srcW = vb && vb.width > 0 ? vb.width : svgEl.clientWidth || 600;
  const srcH = vb && vb.height > 0 ? vb.height : svgEl.clientHeight || 800;
  const width = options?.width ?? 900;
  const height = options?.height ?? Math.round((width * srcH) / srcW);

  const img = await loadSvgAsImage(svgEl);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立 Canvas 繪圖環境');

  ctx.fillStyle = options?.bg ?? '#fffaf5';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG 轉換失敗'));
    }, 'image/png');
  });
}

/**
 * 將「外圈曼陀羅 SVG」與「正中央人體圖 SVG」合成為一張 1200×1200 高清 PNG
 */
export async function compositeMandalaToPngBlob(
  mandalaSvg: SVGSVGElement,
  coreBodyGraphSvg: SVGSVGElement | null,
  size = 1200
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立 Canvas 繪圖環境');

  ctx.fillStyle = '#fffaf5';
  ctx.fillRect(0, 0, size, size);

  const outerImg = await loadSvgAsImage(mandalaSvg);
  ctx.drawImage(outerImg, 0, 0, size, size);

  if (coreBodyGraphSvg) {
    const coreImg = await loadSvgAsImage(coreBodyGraphSvg);
    const coreH = size * 0.42;
    const vb = coreBodyGraphSvg.viewBox?.baseVal;
    const aspect = vb && vb.height > 0 ? vb.width / vb.height : 200 / 350;
    const coreW = coreH * aspect;
    ctx.drawImage(coreImg, (size - coreW) / 2, (size - coreH) / 2, coreW, coreH);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('曼陀羅 PNG 合成失敗'));
    }, 'image/png');
  });
}
