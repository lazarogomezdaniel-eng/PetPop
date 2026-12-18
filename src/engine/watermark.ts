/**
 * Free-tier watermark ported from LolyLine's applyWatermark():
 * 1. Balanced 3-point diagonal wordmark (-24°) — white halo + dark translucent fill,
 *    readable over light and dark art without covering the pet's face.
 * 2. Discreet bottom-right "PopPet • Free" pill.
 */
export function applyWatermark(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();

  const diagFont = Math.max(20, Math.round(width * 0.044));
  ctx.font = `800 ${diagFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(4, Math.round(diagFont * 0.14));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.40)';

  const angle = (-24 * Math.PI) / 180;
  const positions: [number, number][] = [
    [width * 0.26, height * 0.22],
    [width * 0.72, height * 0.44],
    [width * 0.3, height * 0.78],
  ];
  for (const [x, y] of positions) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeText('PopPet', 0, 0);
    ctx.fillText('PopPet', 0, 0);
    ctx.restore();
  }

  const badgeFont = Math.max(14, Math.round(width * 0.026));
  ctx.font = `700 ${badgeFont}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  const label = 'PopPet • Free';
  const textW = ctx.measureText(label).width;
  const padX = Math.round(badgeFont * 0.75);
  const padY = Math.round(badgeFont * 0.44);
  const boxW = textW + padX * 2;
  const boxH = badgeFont + padY * 2;
  const margin = Math.round(width * 0.025);
  const rx = width - margin - boxW;
  const ry = height - margin - boxH;
  const radius = Math.round(boxH * 0.38);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(rx, ry, boxW, boxH, radius);
  } else {
    ctx.rect(rx, ry, boxW, boxH);
  }
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.fillText(label, rx + boxW / 2, ry + boxH / 2);

  ctx.restore();
}
