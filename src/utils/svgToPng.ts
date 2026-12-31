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

export interface ExportPlanetRow {
  label: string;
  gateLine: string;
  fixSym?: string;
  glyphD?: string;
  glyphDot?: [number, number];
  isAngle?: boolean;
  muted?: boolean;
}

/**
 * 將「左欄無意識/設計星體列表 ＋ 中央 2D 本命人體圖 SVG ＋ 右欄意識/個性星體列表」
 * 合成為單張完整高清 PNG，供 Notion 存檔使用。
 */
export async function compositeBodygraphWithPlanetsToPngBlob(
  bodygraphSvg: SVGSVGElement,
  leftTitle: string,
  leftRows: ExportPlanetRow[],
  rightTitle: string,
  rightRows: ExportPlanetRow[],
  options?: { width?: number; bg?: string }
): Promise<Blob> {
  const totalW = options?.width ?? 1160;
  const colW = 210;
  const centerW = totalW - colW * 2;
  const padY = 28;

  const vb = bodygraphSvg.viewBox?.baseVal;
  const srcW = vb && vb.width > 0 ? vb.width : bodygraphSvg.clientWidth || 600;
  const srcH = vb && vb.height > 0 ? vb.height : bodygraphSvg.clientHeight || 800;
  const centerH = Math.round((centerW * srcH) / srcW);

  const maxRows = Math.max(leftRows.length, rightRows.length, 13);
  const minColH = 54 + maxRows * 40 + 20;
  const totalH = Math.max(centerH + padY * 2, minColH + padY * 2);

  const img = await loadSvgAsImage(bodygraphSvg);
  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('無法建立 Canvas 繪圖環境');

  ctx.fillStyle = options?.bg ?? '#fffaf5';
  ctx.fillRect(0, 0, totalW, totalH);

  // 中央繪製 2D 本命圖
  const imgY = Math.round((totalH - centerH) / 2);
  ctx.drawImage(img, colW, imgY, centerW, centerH);

  const drawColumn = (
    xStart: number,
    title: string,
    rows: ExportPlanetRow[],
    color: string,
    align: 'left' | 'right'
  ) => {
    const headerY = padY + 20;
    ctx.save();
    ctx.font = '700 18px "Noto Sans TC", sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, xStart + colW / 2, headerY);

    // 標題底線
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(xStart + 20, headerY + 18);
    ctx.lineTo(xStart + colW - 20, headerY + 18);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const listTop = headerY + 42;
    const availH = totalH - listTop - padY;
    const step = Math.min(46, Math.max(30, availH / Math.max(rows.length, 1)));

    rows.forEach((row, idx) => {
      const cy = listTop + idx * step + step / 2;
      ctx.save();
      ctx.globalAlpha = row.muted ? 0.35 : 1;
      ctx.fillStyle = color;
      ctx.strokeStyle = color;

      const glyphX = align === 'left' ? xStart + 44 : xStart + colW - 44;
      const valX = align === 'left' ? xStart + 114 : xStart + colW - 114;
      const fixX = align === 'left' ? xStart + 172 : xStart + colW - 172;

      if (row.isAngle || !row.glyphD) {
        ctx.font = '700 14px "Noto Sans TC", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(row.label, glyphX, cy);
      } else {
        ctx.save();
        ctx.translate(glyphX, cy);
        ctx.scale(1.45, 1.45);
        ctx.lineWidth = 1.35;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const p2d = new Path2D(row.glyphD);
        ctx.stroke(p2d);
        if (row.glyphDot) {
          ctx.beginPath();
          ctx.arc(row.glyphDot[0], row.glyphDot[1], 1.15, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.font = '700 20px "Noto Sans TC", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(row.gateLine, valX, cy + 1);

      if (row.fixSym) {
        ctx.font = '700 14px "Noto Sans TC", sans-serif';
        ctx.fillText(row.fixSym, fixX, cy);
      }
      ctx.restore();
    });

    ctx.restore();
  };

  drawColumn(0, leftTitle, leftRows, '#c86d16', 'left');
  drawColumn(colW + centerW, rightTitle, rightRows, '#1e293b', 'right');

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('含星體列表之本命圖 PNG 合成失敗'));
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
