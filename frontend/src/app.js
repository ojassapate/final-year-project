// Extracted application entry; behavior-preserving modularization in progress.
import './styles/foundation.css';
import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { initShell } from './app/shell.js';

initShell();

    const API_BASE = window.CV_CAD_API_BASE || 'http://localhost:8000';
    const apiFetch = (url, options = {}) => {
      const headers = new Headers(options.headers || {});
      if (window.__CV_CAD_API_KEY__) headers.set('X-API-Key', window.__CV_CAD_API_KEY__);
      return fetch(url, { ...options, headers });
    };
    const container = document.getElementById('viewport');
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 100);
    camera.position.set(3.8, 3.0, 3.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      announce('3D graphics context lost. Waiting for the renderer to recover.');
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      announce('3D graphics context restored.');
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 1.0, 0);

    scene.add(new THREE.GridHelper(6, 12, 0x334155, 0x1E293B));
    scene.add(new THREE.AxesHelper(1.2));
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
    dirLight.position.set(5, 8, 5);
    scene.add(dirLight);

    let scanCloud = null;
    let refCloud = null;
    let lastReport = null;
    const localHistory = [];

    const announce = (message) => {
      const region = document.getElementById('app-live-region');
      if (region) region.textContent = message;
    };

    const showInterfaceError = (message, statusElementId) => {
      announce(message);
      if (statusElementId) setStatus(document.getElementById(statusElementId), message, 'fail');
    };

    function setCameraPreset(preset) {
      const positions = {
        iso: [3.8, 3.0, 3.8],
        top: [0, 6.0, 0],
        front: [0, 1.0, 6.0],
        side: [6.0, 1.0, 0],
      };
      const position = positions[preset] || positions.iso;
      camera.position.set(position[0], position[1], position[2]);
      controls.target.set(0, 1.0, 0);
      controls.update();
    }

    function updateClock() {
      const now = new Date();
      const clock = document.getElementById('clock-badge');
      if (!clock) return;
      const date = now.toISOString().slice(0, 10);
      const time = now.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
      clock.textContent = time;
      clock.title = `${date} ${time}`;
    }
    setInterval(updateClock, 1000);
    updateClock();

    function deviationColor(dev, tol) {
      const absDev = Math.abs(dev);
      const ratio = Math.min(absDev / (tol * 2.0), 1.0);
      const color = new THREE.Color();
      if (absDev <= tol) color.setHex(0x10B981);
      else if (dev > 0) color.setHex(ratio < 0.75 ? 0xF59E0B : 0xEF4444);
      else color.setHex(ratio < 0.75 ? 0x06B6D4 : 0x3B82F6);
      return color;
    }

    function renderClouds(data, tol) {
      if (scanCloud) { scene.remove(scanCloud); scanCloud.geometry.dispose(); scanCloud.material.dispose(); }
      if (refCloud) { scene.remove(refCloud); refCloud.geometry.dispose(); refCloud.material.dispose(); }

      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(data.points.length * 3);
      const cols = new Float32Array(data.points.length * 3);
      for (let i = 0; i < data.points.length; i++) {
        pos[i * 3] = data.points[i][0];
        pos[i * 3 + 1] = data.points[i][2];
        pos[i * 3 + 2] = data.points[i][1];
        const c = deviationColor(data.deviations[i], tol);
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      scanCloud = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.025, vertexColors: true }));
      scanCloud.visible = document.getElementById('toggle-scan').checked;
      scene.add(scanCloud);

      if (!renderer.domElement.dataset.probeBound) {
        renderer.domElement.dataset.probeBound = 'true';
        const raycaster = new THREE.Raycaster();
        raycaster.params.Points.threshold = 0.08;
        const pointer = new THREE.Vector2();

        renderer.domElement.addEventListener('click', (event) => {
          if (!lastReport?.points?.length) return;
          const rect = renderer.domElement.getBoundingClientRect();
          pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
          pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointer, camera);
          const hit = raycaster.intersectObject(scanCloud, false)[0];
          if (!hit || hit.index === undefined) return;

          const point = lastReport.points[hit.index];
          const deviation = lastReport.deviations[hit.index];
          const angle = (Math.atan2(point[1], point[0]) * 180 / Math.PI + 360) % 360;
          selectSurfaceRegion(angle, point[2], deviation);
        });
      }

      if (data.ref_points && data.ref_points.length > 0) {
        const rGeo = new THREE.BufferGeometry();
        const rPos = new Float32Array(data.ref_points.length * 3);
        for (let i = 0; i < data.ref_points.length; i++) {
          rPos[i * 3] = data.ref_points[i][0];
          rPos[i * 3 + 1] = data.ref_points[i][2];
          rPos[i * 3 + 2] = data.ref_points[i][1];
        }
        rGeo.setAttribute('position', new THREE.BufferAttribute(rPos, 3));
        refCloud = new THREE.Points(rGeo, new THREE.PointsMaterial({ size: 0.022, color: 0x38BDF8, transparent: true, opacity: 0.2 }));
        refCloud.visible = document.getElementById('toggle-ref').checked;
        scene.add(refCloud);
      }
    }

    function deviationStatus(deviation, tolerance) {
      if (Math.abs(deviation) <= tolerance) return 'Within tolerance';
      return deviation > 0 ? 'Over-material' : 'Under-material';
    }

    function setStatus(element, text, status = '') {
      if (!element) return;
      element.textContent = text;
      element.className = `workflow-status${status ? ` ${status}` : ''}`;
    }

    function selectNearestSurfaceRegion(angle, data) {
      if (!data?.points?.length) return;
      let nearestIndex = 0;
      let nearestDistance = Infinity;
      data.points.forEach((point, index) => {
        const pointAngle = (Math.atan2(point[1], point[0]) * 180 / Math.PI + 360) % 360;
        const distance = Math.abs(((pointAngle - angle + 540) % 360) - 180);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });
      selectSurfaceRegion(
        angle,
        data.points[nearestIndex][2],
        data.deviations[nearestIndex],
      );
    }

    function selectSurfaceRegion(angle, z, deviation) {
      const tolerance = Number(document.getElementById('tol-slider')?.value || 0.15);
      document.getElementById('surface-angle').textContent = `${angle.toFixed(1)}°`;
      document.getElementById('surface-z').textContent = `${Number(z).toFixed(3)} mm`;
      document.getElementById('surface-dev').textContent = `${Number(deviation) >= 0 ? '+' : ''}${Number(deviation).toFixed(4)} mm`;
      document.getElementById('surface-severity').textContent = deviationStatus(deviation, tolerance);
      setStatus(document.getElementById('surface-status'), `Selected ${angle.toFixed(1)}°`, Math.abs(deviation) <= tolerance ? 'pass' : 'fail');
    }

    function renderDedicatedSurface(canvas, data, tolerance) {
      const ctx = canvas.getContext('2d');
      const width = Math.max(300, canvas.clientWidth);
      const height = Math.max(220, canvas.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0b111a';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(148,163,184,0.12)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 8; i++) {
        const y = (height / 8) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      if (!data?.points?.length) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px ui-monospace';
        ctx.textAlign = 'center';
        ctx.fillText('Run a scan to populate surface data', width / 2, height / 2);
        return;
      }

      const defectsOnly = document.getElementById('surface-defects-only')?.checked;
      data.points.forEach((point, index) => {
        const deviation = data.deviations[index];
        if (defectsOnly && Math.abs(deviation) <= tolerance) return;
        const angle = (Math.atan2(point[1], point[0]) * 180 / Math.PI + 360) % 360;
        const z = Math.min(1, Math.max(0, point[2] / 2.5));
        const x = (angle / 360) * width;
        const y = (1 - z) * height;
        const absDeviation = Math.abs(deviation);
        ctx.fillStyle = absDeviation <= tolerance
          ? '#10b981'
          : deviation > 0
            ? (absDeviation > tolerance * 1.5 ? '#ef4444' : '#f59e0b')
            : (absDeviation > tolerance * 1.5 ? '#3b82f6' : '#06b6d4');
        ctx.fillRect(x, y, Math.max(1.5, width / data.points.length), 3);
      });
    }

    function renderPanorama(data, tol) {
      const canvas = document.getElementById('pano-canvas');
      const dedicatedCanvas = document.getElementById('surface-canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      ctx.fillStyle = '#0B111A';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < data.points.length; i++) {
        const p = data.points[i];
        const angle = (Math.atan2(p[1], p[0]) * 180 / Math.PI + 360) % 360;
        const z = Math.min(Math.max(p[2] / 2.5, 0), 1);
        const dev = data.deviations[i];
        const absD = Math.abs(dev);
        const x = (angle / 360) * canvas.width;
        const y = (1 - z) * (canvas.height - 6) + 3;
        if (absD <= tol) ctx.fillStyle = 'rgba(16, 185, 129, 0.8)';
        else if (dev > 0) ctx.fillStyle = absD > tol * 1.5 ? '#EF4444' : '#F59E0B';
        else ctx.fillStyle = absD > tol * 1.5 ? '#3B82F6' : '#06B6D4';
        ctx.fillRect(x, y, 2, 2);
      }

      if (dedicatedCanvas) renderDedicatedSurface(dedicatedCanvas, data, tol);

      if (!canvas.dataset.probeBound) {
        canvas.dataset.probeBound = 'true';
        canvas.addEventListener('click', (event) => {
          const rect = canvas.getBoundingClientRect();
          const angle = ((event.clientX - rect.left) / rect.width) * 360;
          selectNearestSurfaceRegion(angle, data);
        });
      }

      if (dedicatedCanvas && !dedicatedCanvas.dataset.probeBound) {
        dedicatedCanvas.dataset.probeBound = 'true';
        let keyboardAngle = 0;
        dedicatedCanvas.addEventListener('keydown', (event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          if (event.key === 'ArrowLeft') keyboardAngle = Math.max(0, keyboardAngle - 5);
          if (event.key === 'ArrowRight') keyboardAngle = Math.min(360, keyboardAngle + 5);
          if (event.key === 'Home') keyboardAngle = 0;
          if (event.key === 'End') keyboardAngle = 360;
          selectNearestSurfaceRegion(keyboardAngle, data);
        });
        dedicatedCanvas.addEventListener('click', (event) => {
          const rect = dedicatedCanvas.getBoundingClientRect();
          const angle = ((event.clientX - rect.left) / rect.width) * 360;
          selectNearestSurfaceRegion(angle, data);
        });
      }
    }

    function renderHistogram(deviations, tol) {
      const canvas = document.getElementById('hist-canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!deviations || deviations.length === 0) return;

      const bins = 40, range = tol * 2.5;
      const counts = new Array(bins).fill(0);
      for (const d of deviations) {
        const idx = Math.min(bins - 1, Math.max(0, Math.floor(((d + range) / (2 * range)) * bins)));
        counts[idx]++;
      }
      const maxC = Math.max(...counts, 1);
      const barW = (canvas.width - 8) / bins;
      for (let i = 0; i < bins; i++) {
        const binCenter = -range + ((i + 0.5) / bins) * (2 * range);
        ctx.fillStyle = Math.abs(binCenter) <= tol ? 'rgba(16, 185, 129, 0.6)' : (binCenter > 0 ? 'rgba(239, 68, 68, 0.7)' : 'rgba(59, 130, 246, 0.7)');
        const h = (counts[i] / maxC) * (canvas.height - 8);
        ctx.fillRect(4 + i * barW, canvas.height - 4 - h, Math.max(1, barW - 1), h);
      }
    }

    function renderSpc(items) {
      const canvas = document.getElementById('spc-cyl-canvas');
      const ctx = canvas.getContext('2d');
      canvas.width = canvas.clientWidth;
      canvas.height = canvas.clientHeight;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const rev = [...items].reverse();
      if (rev.length > 1) {
        const maxR = Math.max(...rev.map(r => r.rms_deviation_mm), 0.15);
        ctx.strokeStyle = '#06B6D4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        rev.forEach((r, idx) => {
          const x = (idx / (rev.length - 1)) * (canvas.width - 12) + 6;
          const y = canvas.height - 6 - (r.rms_deviation_mm / maxR) * (canvas.height - 12);
          if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
    }

    function renderMetrologyCharts(deviations, tolerance) {
      const histCanvas = document.getElementById('metrology-hist-canvas');
      if (histCanvas) {
        const ctx = histCanvas.getContext('2d');
        const width = Math.max(220, histCanvas.clientWidth);
        const height = Math.max(180, histCanvas.clientHeight);
        const dpr = window.devicePixelRatio || 1;
        histCanvas.width = width * dpr;
        histCanvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        if (!deviations?.length) return;
        const bins = 30;
        const range = tolerance * 2.5;
        const counts = new Array(bins).fill(0);
        deviations.forEach((value) => {
          const index = Math.min(bins - 1, Math.max(0, Math.floor(((value + range) / (2 * range)) * bins)));
          counts[index]++;
        });
        const maximum = Math.max(...counts, 1);
        const barWidth = width / bins;
        counts.forEach((count, index) => {
          const center = -range + ((index + 0.5) / bins) * (2 * range);
          ctx.fillStyle = Math.abs(center) <= tolerance ? '#10b981' : center > 0 ? '#ef4444' : '#3b82f6';
          const barHeight = (count / maximum) * (height - 18);
          ctx.fillRect(index * barWidth + 1, height - barHeight - 8, Math.max(1, barWidth - 2), barHeight);
        });
      }

      const spcCanvas = document.getElementById('metrology-spc-canvas');
      if (spcCanvas) {
        const ctx = spcCanvas.getContext('2d');
        const width = Math.max(220, spcCanvas.clientWidth);
        const height = Math.max(180, spcCanvas.clientHeight);
        const dpr = window.devicePixelRatio || 1;
        spcCanvas.width = width * dpr;
        spcCanvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const items = localHistory.length ? localHistory : [{ rms_deviation_mm: Number(document.getElementById('metrology-rms')?.textContent?.split(' ')[0]) || 0 }];
        const maximum = Math.max(...items.map((item) => Number(item.rms_deviation_mm) || 0), tolerance);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        items.forEach((item, index) => {
          const x = items.length === 1 ? width / 2 : 8 + (index / (items.length - 1)) * (width - 16);
          const y = height - 8 - ((Number(item.rms_deviation_mm) || 0) / maximum) * (height - 16);
          if (index === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
    }

    async function loadHistory() {
      try {
        const res = await apiFetch(`${API_BASE}/api/history?limit=8`);
        if (!res.ok) throw new Error('Offline');
        const { items } = await res.json();
        renderSpc(items);
      } catch {
        renderSpc(localHistory);
      }
    }

    function updateUI(data, tol) {
      lastReport = data;
      window.__cvCadLatestReport = data;
      ['export-btn', 'export-csv-btn', 'export-stl-btn', 'export-pdf-btn', 'report-json', 'report-csv', 'report-stl', 'report-print'].forEach((id) => {
        const button = document.getElementById(id);
        if (button) button.disabled = false;
      });
      announce(`Inspection ${data.status}. RMS deviation ${data.rms_deviation_mm} millimeters.`);
      const operatorVerdict = document.getElementById('operator-verdict');
      if (operatorVerdict) {
        operatorVerdict.textContent = data.status === 'PASS' ? 'PASS' : 'FAIL';
        operatorVerdict.className = `operator-verdict${data.status === 'PASS' ? '' : ' fail'}`;
      }
      renderClouds(data, tol);
      renderPanorama(data, tol);
      renderHistogram(data.deviations, tol);

      const setupLastResult = document.getElementById('setup-last-result');
      if (setupLastResult) {
        setupLastResult.textContent = `${data.status} · RMS ${data.rms_deviation_mm} mm · ${data.in_tolerance_pct}% in tolerance`;
      }

      document.getElementById('m-rms').textContent = `${data.rms_deviation_mm} mm`;
      document.getElementById('m-pts').textContent = (data.point_count || data.points.length).toLocaleString();
      const tolEl = document.getElementById('m-tol');
      tolEl.textContent = `±${tol.toFixed(3)} mm [${data.status}]`;
      tolEl.className = data.status === 'PASS' ? 'text-emerald-400' : 'text-red-400';

      document.getElementById('scale-max').textContent = `+${(tol * 2).toFixed(2)} mm`;
      document.getElementById('scale-min').textContent = `-${(tol * 2).toFixed(2)} mm`;
      document.getElementById('pano-footer').textContent = `Defects detected: ${data.defects_count ?? '--'} | Severity: ${data.severity ?? '--'} | Inspection Area: 4,520 mm²`;

      setStatus(document.getElementById('surface-status'), `${data.status} · ${data.defects_count ?? 0} defects`, data.status === 'PASS' ? 'pass' : 'fail');
      setStatus(document.getElementById('metrology-status'), `${data.status} inspection result`, data.status === 'PASS' ? 'pass' : 'fail');
      document.getElementById('metrology-rms').textContent = `${data.rms_deviation_mm} mm`;
      document.getElementById('metrology-tolerance-pct').textContent = `${data.in_tolerance_pct}%`;
      document.getElementById('metrology-defects').textContent = `${data.defects_count ?? '--'}`;
      document.getElementById('metrology-status-value').textContent = data.status;
      document.getElementById('metrology-diameter').textContent = data.est_diameter_mm !== undefined ? `${data.est_diameter_mm.toFixed(3)} mm` : '--';

      const setGdt = (id, val, limit) => {
        const el = document.getElementById(id);
        const tolCell = document.getElementById(`${id}-tol`);
        const st = document.getElementById(`${id}-st`);
        if (tolCell) tolCell.textContent = `±${limit.toFixed(2)}`;
        if (val === undefined) { el.textContent = '--'; st.textContent = '--'; return; }
        el.textContent = `${val.toFixed(3)}`;
        const ok = val <= limit;
        st.textContent = ok ? 'PASS' : 'FAIL';
        st.className = `text-right font-bold ${ok ? 'text-emerald-400' : 'text-red-400'}`;
      };
      setGdt('gdt-flat', data.flatness_mm, tol);
      setGdt('gdt-cyl', data.cylindricity_mm, tol * 1.5);
      setGdt('gdt-conc', data.concentricity_mm, tol);
      document.getElementById('gdt-dia').textContent = data.est_diameter_mm !== undefined ? `${data.est_diameter_mm.toFixed(3)}` : '--';

      const setMetrologyFeature = (prefix, val, limit) => {
        const actual = document.getElementById(`metrology-${prefix}`);
        const limitEl = document.getElementById(`metrology-${prefix}-limit`);
        const statusEl = document.getElementById(`metrology-${prefix}-status`);
        if (actual) actual.textContent = val === undefined ? '--' : `${val.toFixed(3)} mm`;
        if (limitEl) limitEl.textContent = `±${limit.toFixed(3)} mm`;
        if (statusEl) {
          const passed = val !== undefined && val <= limit;
          statusEl.textContent = passed ? 'PASS' : 'FAIL';
          statusEl.style.color = passed ? '#34d399' : '#f87171';
        }
      };
      setMetrologyFeature('flatness', data.flatness_mm, tol);
      setMetrologyFeature('cylindricity', data.cylindricity_mm, tol * 1.5);
      setMetrologyFeature('concentricity', data.concentricity_mm, tol);

      renderMetrologyCharts(data.deviations, tol);

      loadHistory();
    }

    async function runScan() {
      document.getElementById('loading-overlay').classList.remove('hidden');
      const tol = parseFloat(document.getElementById('tol-slider').value);
      const partName = encodeURIComponent(document.getElementById('part-select').value);
      const badge = document.getElementById('backend-badge');
      try {
        const res = await apiFetch(`${API_BASE}/api/scan/sandbox?tolerance_mm=${tol}&part_name=${partName}`, { method: 'POST' });
        if (!res.ok) {
          let detail = `${res.status} ${res.statusText}`;
          try {
            const body = await res.json();
            if (body.detail) detail = body.detail;
          } catch {}
          throw new Error(detail);
        }
        const data = await res.json();
        badge.textContent = '● 3D SCANNER: ACTIVE';
        badge.className = 'px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400';
        updateUI(data, tol);
      } catch (error) {
        lastReport = null;
        window.__cvCadLatestReport = null;
        ['export-btn', 'export-csv-btn', 'export-stl-btn', 'export-pdf-btn', 'report-json', 'report-csv', 'report-stl', 'report-print'].forEach((id) => {
          const button = document.getElementById(id);
          if (button) button.disabled = true;
        });
        badge.textContent = '● 3D SCANNER: OFFLINE';
        badge.className = 'px-2.5 py-1 rounded bg-red-500/10 border border-red-500/30 text-red-400';
        const operatorVerdict = document.getElementById('operator-verdict');
        if (operatorVerdict) {
          operatorVerdict.textContent = 'OFFLINE';
          operatorVerdict.className = 'operator-verdict fail';
        }
        setStatus(document.getElementById('setup-backend-status'), error.message, 'fail');
        setStatus(document.getElementById('metrology-status'), 'No valid result', 'fail');
        setStatus(document.getElementById('surface-status'), 'No valid result', 'fail');
        announce(`Scan unavailable: ${error.message}`);
      } finally {
        document.getElementById('loading-overlay').classList.add('hidden');
      }
    }

    async function runOcr(imageFile = null) {
      try {
        let res;
        if (imageFile) {
          const form = new FormData();
          form.append('file', imageFile);
          res = await apiFetch(`${API_BASE}/api/vision/ocr`, { method: 'POST', body: form });
        } else {
          res = await apiFetch(`${API_BASE}/api/vision/ocr`, { method: 'POST' });
        }
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const data = await res.json();
        if (data.detections && data.detections.length > 0) {
          document.getElementById('ocr-main-text').textContent = data.detections[0].text;
          document.getElementById('ocr-main-conf').textContent = `CONF: ${(data.detections[0].confidence * 100).toFixed(1)}%`;

          const detectionList = document.getElementById('vision-detections');
          if (detectionList) {
            detectionList.replaceChildren();
            data.detections.forEach((detection) => {
              const row = document.createElement('div');
              row.className = 'detection-row';
              const left = document.createElement('div');
              const text = document.createElement('strong');
              text.textContent = detection.text;
              const category = document.createElement('span');
              category.textContent = detection.category || 'General Marking';
              left.append(text, category);
              const confidence = document.createElement('span');
              confidence.textContent = `${(detection.confidence * 100).toFixed(1)}%`;
              row.append(left, confidence);
              detectionList.append(row);
            });
          }
          setStatus(document.getElementById('vision-status'), `${data.count} markings detected`, 'pass');
        }
        if (data.bores) {
          document.getElementById('bore-overlays').innerHTML = data.bores.map(b => `
            <div style="left:${b.x_pct}%;top:${b.y_pct}%" class="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5">
              <div class="w-5 h-5 rounded-full border-2 border-emerald-400"></div>
              <div class="px-1.5 py-0.5 rounded bg-[#0B111A]/90 border border-emerald-500/50 text-[10px] font-mono text-emerald-300">
                ${b.label} Ø ${b.diameter_mm.toFixed(2)} mm
              </div>
            </div>
          `).join('');

          const boreList = document.getElementById('vision-bores');
          const boreOverlay = document.getElementById('vision-bore-overlays');
          if (boreList) {
            boreList.replaceChildren();
            data.bores.forEach((bore) => {
              const row = document.createElement('div');
              row.className = 'detection-row';
              row.innerHTML = `<strong>${bore.label}</strong><span>Ø ${bore.diameter_mm.toFixed(2)} mm</span>`;
              boreList.append(row);
            });
          }
          if (boreOverlay) {
            boreOverlay.replaceChildren();
            data.bores.forEach((bore) => {
              const tag = document.createElement('div');
              tag.className = 'vision-bore-tag';
              tag.style.left = `${bore.x_pct}%`;
              tag.style.top = `${bore.y_pct}%`;
              tag.textContent = `Ø ${bore.diameter_mm.toFixed(2)} mm`;
              boreOverlay.append(tag);
            });
          }
        }
      } catch (error) {
        setStatus(document.getElementById('vision-status'), error.message, 'fail');
      }
    }

    document.getElementById('tol-slider').oninput = (e) => {
      document.getElementById('tol-val').textContent = e.target.value;
      const setupTolerance = document.getElementById('setup-tolerance');
      const setupToleranceValue = document.getElementById('setup-tolerance-value');
      if (setupTolerance) setupTolerance.value = e.target.value;
      if (setupToleranceValue) setupToleranceValue.textContent = `${Number(e.target.value).toFixed(2)} mm`;
    };
    document.getElementById('toggle-scan').onchange = (e) => { if (scanCloud) scanCloud.visible = e.target.checked; };
    document.getElementById('toggle-ref').onchange = (e) => { if (refCloud) refCloud.visible = e.target.checked; };
    document.getElementById('reset-cam-btn').onclick = () => setCameraPreset('iso');
    document.querySelectorAll('[data-camera]').forEach((button) => {
      button.addEventListener('click', () => setCameraPreset(button.dataset.camera));
    });
    document.getElementById('scan-btn').onclick = runScan;
    document.getElementById('part-select').onchange = runScan;
    document.getElementById('ocr-btn').onclick = runOcr;
    document.getElementById('vision-run-ocr')?.addEventListener('click', () => runOcr(window.__visionOcrFile || null));
    document.getElementById('vision-image-upload')?.addEventListener('change', (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      window.__visionOcrFile = file;
      setStatus(document.getElementById('vision-status'), `${file.name} ready`);
    });

    document.getElementById('cad-upload').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const overlay = document.getElementById('loading-overlay');
      const statusPill = document.getElementById('sys-status-pill');
      overlay.classList.remove('hidden');
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await apiFetch(`${API_BASE}/api/cad/upload`, { method: 'POST', body: form });
        if (!res.ok) {
          let detail = `${res.status} ${res.statusText}`;
          try {
            const errBody = await res.json();
            if (errBody?.detail) detail = errBody.detail;
          } catch {}
          throw new Error(detail);
        }
        const data = await res.json();
        if (statusPill) {
          statusPill.textContent = `CAD: ${data.filename}`;
          statusPill.className = 'px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/40 text-cyan-300';
        }
        await runScan();
      } catch (err) {
        if (statusPill) {
          statusPill.textContent = 'UPLOAD FAILED';
          statusPill.className = 'px-2.5 py-1 rounded bg-red-500/10 border border-red-500/40 text-red-400';
        }
        showInterfaceError(`Upload CAD failed: ${err.message}`, 'setup-backend-status');
      } finally {
        overlay.classList.add('hidden');
        e.target.value = '';
      }
    };

    document.getElementById('auto-id-btn').onclick = async () => {
      const overlay = document.getElementById('loading-overlay');
      const statusPill = document.getElementById('sys-status-pill');
      const tol = parseFloat(document.getElementById('tol-slider').value);
      overlay.classList.remove('hidden');
      try {
        const res = await apiFetch(`${API_BASE}/api/scan/auto-identify?tolerance_mm=${tol}`, { method: 'POST' });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const data = await res.json();
        if (statusPill && data.identified_part) {
          statusPill.textContent = `MATCH: ${data.identified_part} · ${data.confidence_pct ?? '--'}%`;
        }
        updateUI(data, tol);
      } catch (err) {
        showInterfaceError(`Auto-ID failed: ${err.message}`, 'setup-backend-status');
      } finally {
        overlay.classList.add('hidden');
      }
    };

    document.getElementById('surface-diff-btn').onclick = async () => {
      try {
        const res = await apiFetch(`${API_BASE}/api/vision/surface-diff`, { method: 'POST' });
        const d = await res.json();
        document.getElementById('surface-diff-result').textContent = `Match: ${d.surface_match_pct}% (${d.status})`;
        setStatus(document.getElementById('surface-status'), `Surface match ${d.surface_match_pct}% · ${d.status}`, d.status === 'PASS' ? 'pass' : 'fail');
      } catch {
        document.getElementById('surface-diff-result').textContent = 'Backend offline';
        setStatus(document.getElementById('surface-status'), 'Surface diff unavailable', 'fail');
      }
    };
    document.getElementById('surface-diff-view-btn')?.addEventListener('click', () => {
      document.getElementById('surface-diff-btn')?.click();
    });
    document.getElementById('surface-defects-only')?.addEventListener('change', () => {
      if (lastReport) {
        renderDedicatedSurface(
          document.getElementById('surface-canvas'),
          lastReport,
          Number(document.getElementById('tol-slider')?.value || 0.15),
        );
      }
    });

    document.getElementById('export-btn').onclick = () => {
      if (!lastReport) {
        showInterfaceError('No valid scan result available for export.', 'report-status');
        return;
      }
      const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'inspection_report.json'; a.click();
    };
    document.getElementById('export-csv-btn').onclick = () => {
      if (!lastReport) {
        showInterfaceError('No valid scan result available for export.', 'report-status');
        return;
      }
      const rows = ['index,x,y,z,dev_mm', ...lastReport.points.map((p, i) => `${i},${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)},${lastReport.deviations[i].toFixed(4)}`)];
      const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'deviations.csv'; a.click();
    };
    document.getElementById('export-stl-btn').onclick = async () => {
      if (!lastReport) {
        showInterfaceError('No valid scan result available for STL export.', 'report-status');
        return;
      }
      try {
        const res = await apiFetch(`${API_BASE}/api/scan/reconstruct?fmt=stl`, { method: 'POST' });
        if (!res.ok) {
          let detail = `${res.status} ${res.statusText}`;
          try {
            const body = await res.json();
            if (body.detail) detail = body.detail;
          } catch {}
          throw new Error(detail);
        }
        const blob = await res.blob();
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'reconstructed.stl'; a.click();
      } catch (error) {
        showInterfaceError(`STL export failed: ${error.message}`, 'report-status');
      }
    };
    document.getElementById('export-pdf-btn').onclick = () => {
      if (!lastReport) {
        showInterfaceError('No valid scan result available for report printing.', 'report-status');
        return;
      }
      window.print();
    };

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        camera.aspect = Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1);
        camera.updateProjectionMatrix();
        renderer.setSize(container.clientWidth, container.clientHeight, false);
        if (lastReport) renderPanorama(lastReport, Number(document.getElementById('tol-slider')?.value || 0.15));
      }, 120);
    });

    function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); }
    animate();
    runScan();
    runOcr();

