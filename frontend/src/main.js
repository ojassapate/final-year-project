/**
 * CV-CAD Inspector — Modular Frontend Entry
 * Precision Dark Metrology Cockpit (Engineer) + High-Contrast Kiosk (Operator)
 */

import { api } from './api/client.js';
import { renderPanoramaStrip, attachPanoramaClick } from './components/panoramaStrip.js';
import { renderPassFailBanner, renderGdtTable, renderOcrTags, formatMm } from './components/metrologyPanel.js';

export function initCockpit(options = {}) {
  const state = {
    mode: 'engineer',
    tolerance: 0.15,
    defectsOnly: false,
    lastPanorama: [],
    lastResult: null,
  };

  const els = {
    shell: document.querySelector('.app-shell'),
    backendBadge: document.getElementById('backend-badge'),
    modeButtons: document.querySelectorAll('.mode-btn'),
    panoramaCanvas: document.getElementById('panorama-canvas'),
    defectsToggle: document.getElementById('defects-only-toggle'),
    tolSlider: document.getElementById('tol-slider'),
    tolVal: document.getElementById('tol-val'),
    passFailBanner: document.getElementById('pass-fail-banner'),
    gdtBody: document.getElementById('gdt-table-body'),
    ocrList: document.getElementById('ocr-tags'),
    rmsEl: document.getElementById('m-rms'),
    maxDevEl: document.getElementById('m-max-dev'),
    ptsEl: document.getElementById('m-pts'),
    errorBanner: document.getElementById('error-banner'),
  };

  const showError = (msg) => {
    if (!els.errorBanner) return;
    els.errorBanner.textContent = msg || '';
    els.errorBanner.hidden = !msg;
  };

  // Mode toggle (Engineer vs Operator Kiosk)
  els.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode;
      if (!next) return;
      state.mode = next;
      if (els.shell) els.shell.dataset.mode = next;
      els.modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      renderPanoramaStrip(els.panoramaCanvas, state.lastPanorama, {
        tolerance: state.tolerance,
        defectsOnly: state.defectsOnly,
      });
    });
  });

  // Tolerance slider
  if (els.tolSlider) {
    els.tolSlider.addEventListener('input', () => {
      state.tolerance = Number(els.tolSlider.value);
      if (els.tolVal) els.tolVal.textContent = state.tolerance.toFixed(2);
      renderPanoramaStrip(els.panoramaCanvas, state.lastPanorama, {
        tolerance: state.tolerance,
        defectsOnly: state.defectsOnly,
      });
    });
  }

  // Defects-only filter
  if (els.defectsToggle) {
    els.defectsToggle.addEventListener('change', () => {
      state.defectsOnly = els.defectsToggle.checked;
      renderPanoramaStrip(els.panoramaCanvas, state.lastPanorama, {
        tolerance: state.tolerance,
        defectsOnly: state.defectsOnly,
      });
    });
  }

  // Click-to-rotate callback from panoramic strip
  attachPanoramaClick(els.panoramaCanvas, (azimuthDeg) => {
    if (typeof options.onAzimuthSelect === 'function') {
      options.onAzimuthSelect(azimuthDeg);
    }
  });

  // Initial health check
  const checkHealth = async () => {
    try {
      const info = await api.health();
      if (els.backendBadge) {
        els.backendBadge.className = 'status-pill ok';
        els.backendBadge.textContent = `ONLINE · ${info.device || 'CPU'}`;
      }
      showError('');
    } catch (err) {
      if (els.backendBadge) {
        els.backendBadge.className = 'status-pill err';
        els.backendBadge.textContent = 'BACKEND OFFLINE';
      }
      showError(err.message);
    }
  };

  // Expose state updater for scan responses
  const applyScanResult = (result) => {
    state.lastResult = result;
    state.lastPanorama = Array.isArray(result.panorama_deviations)
      ? result.panorama_deviations
      : [];

    if (els.rmsEl) els.rmsEl.textContent = formatMm(result.rms_error);
    if (els.maxDevEl) els.maxDevEl.textContent = formatMm(result.max_deviation);
    if (els.ptsEl) els.ptsEl.textContent = result.point_count?.toLocaleString() ?? '--';

    renderPassFailBanner(els.passFailBanner, result);
    renderGdtTable(els.gdtBody, result.gdt || {});
    renderOcrTags(els.ocrList, result.ocr_markings || []);
    renderPanoramaStrip(els.panoramaCanvas, state.lastPanorama, {
      tolerance: state.tolerance,
      defectsOnly: state.defectsOnly,
    });
  };

  // Resize observer keeps panoramic canvas crisp
  window.addEventListener('resize', () => {
    renderPanoramaStrip(els.panoramaCanvas, state.lastPanorama, {
      tolerance: state.tolerance,
      defectsOnly: state.defectsOnly,
    });
  });

  renderPanoramaStrip(els.panoramaCanvas, []);
  checkHealth();

  return { state, applyScanResult, checkHealth, showError };
}
