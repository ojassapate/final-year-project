/**
 * Metrology Panel Helpers
 * Renders PASS/FAIL status banner, GD&T breakdown rows, and OCR tags.
 */

export function formatMm(value, digits = 3) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--';
  }
  const num = Number(value);
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(digits)} mm`;
}

export function renderPassFailBanner(container, result) {
  if (!container) return;
  if (!result) {
    container.className = 'status-pill';
    container.textContent = 'STATUS: READY';
    return;
  }
  const passed = Boolean(result.passed ?? result.in_tolerance_pct >= 90);
  container.className = `status-pill ${passed ? 'ok' : 'err'}`;
  container.textContent = passed ? 'PASS — IN TOLERANCE' : 'FAIL — OUT OF TOLERANCE';
}

export function renderGdtTable(tbody, gdt = {}) {
  if (!tbody) return;
  const rows = [
    ['Flatness', gdt.flatness],
    ['Est. Diameter', gdt.diameter],
    ['Cylindricity', gdt.cylindricity],
    ['Concentricity', gdt.concentricity],
    ['Perpendicularity', gdt.perpendicularity],
  ];

  tbody.innerHTML = rows
    .map(
      ([label, val]) => `
        <tr>
          <td style="padding: 6px 0; color: var(--text-secondary);">${label}</td>
          <td class="mono-num" style="padding: 6px 0; text-align: right; color: var(--text-primary);">${
            val === null || val === undefined ? '--' : `${Number(val).toFixed(3)} mm`
          }</td>
        </tr>`
    )
    .join('');
}

export function renderOcrTags(container, items = []) {
  if (!container) return;
  if (!items.length) {
    container.innerHTML = `<span style="color: var(--text-muted); font-size: 11px;">No OCR markings extracted yet.</span>`;
    return;
  }
  container.innerHTML = items
    .map(
      (item) => `
        <div style="display:flex; justify-content:space-between; gap:8px; padding:4px 8px; border-radius:4px; background:var(--bg-elevated); border:1px solid var(--border-subtle); font-size:11px;">
          <span style="color:var(--text-secondary);">${item.label || 'MARKING'}</span>
          <span class="mono-num" style="color:var(--text-primary); font-weight:600;">${item.text || '--'}</span>
        </div>`
    )
    .join('');
}
