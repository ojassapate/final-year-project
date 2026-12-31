/**
 * 2D 360° Panoramic Unwrapped Surface Strip
 * Displays signed deviations across azimuth 0° → 360°.
 * Clicking on the strip emits an azimuth angle (degrees) to rotate the 3D viewport.
 */

export function deviationToColor(dev, tolerance = 0.15) {
  const abs = Math.abs(dev);
  if (abs <= tolerance) return '#10b981'; // OK
  if (dev < -tolerance) {
    return abs > tolerance * 1.8 ? '#2563eb' : '#3b82f6'; // Under-material
  }
  return abs > tolerance * 1.8 ? '#ef4444' : '#f59e0b'; // Over-material
}

export function renderPanoramaStrip(canvas, samples = [], options = {}) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(300, Math.floor(rect.width));
  const height = Math.max(80, Math.floor(rect.height));

  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { tolerance = 0.15, defectsOnly = false } = options;

  // Background
  ctx.fillStyle = '#0b0e13';
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal tolerance guide lines
  const midY = height / 2;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(width, midY);
  ctx.stroke();

  if (!samples.length) {
    ctx.fillStyle = '#64748b';
    ctx.font = '11px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Run a scan to populate the 0° → 360° panoramic surface strip', width / 2, midY + 4);
    return;
  }

  const maxRange = Math.max(tolerance * 2.5, 0.35);
  const barW = Math.max(2, width / samples.length);

  samples.forEach((dev, i) => {
    const isDefect = Math.abs(dev) > tolerance;
    if (defectsOnly && !isDefect) return;

    const x = (i / samples.length) * width;
    const clamped = Math.max(-maxRange, Math.min(maxRange, dev));
    const barH = (clamped / maxRange) * (height * 0.38);

    ctx.fillStyle = deviationToColor(dev, tolerance);
    if (barH >= 0) {
      ctx.fillRect(x, midY - barH, barW, Math.max(1.5, barH));
    } else {
      ctx.fillRect(x, midY, barW, Math.max(1.5, Math.abs(barH)));
    }
  });

  // Azimuth tick labels
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('0°', 6, height - 6);
  ctx.textAlign = 'center';
  ctx.fillText('90°', width * 0.25, height - 6);
  ctx.fillText('180°', width * 0.5, height - 6);
  ctx.fillText('270°', width * 0.75, height - 6);
  ctx.textAlign = 'right';
  ctx.fillText('360°', width - 6, height - 6);
}

export function attachPanoramaClick(canvas, onAzimuth) {
  if (!canvas || typeof onAzimuth !== 'function') return;
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onAzimuth(ratio * 360);
  });
}
