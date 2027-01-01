export function initShell() {
  const savedMode = localStorage.getItem('cv-cad-interface-mode');
  const initialMode = savedMode === 'operator' ? 'operator' : 'engineer';

  document.body.dataset.interfaceMode = initialMode;

  document.querySelectorAll('.mode-btn').forEach((button) => {
    const isActive = button.dataset.mode === initialMode;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));

    button.addEventListener('click', () => {
      const mode = button.dataset.mode;
      if (mode !== 'operator' && mode !== 'engineer') return;

      document.body.dataset.interfaceMode = mode;
      localStorage.setItem('cv-cad-interface-mode', mode);

      document.querySelectorAll('.mode-btn').forEach((modeButton) => {
        const active = modeButton === button;
        modeButton.classList.toggle('active', active);
        modeButton.setAttribute('aria-pressed', String(active));
      });
    });
  });

  document.querySelectorAll('.workflow-item').forEach((item) => {
    item.addEventListener('click', () => {
      const workflow = item.dataset.workflow;
      document.querySelectorAll('.workflow-item').forEach((workflowItem) => {
        workflowItem.classList.remove('active');
        workflowItem.removeAttribute('aria-current');
      });
      item.classList.add('active');
      item.setAttribute('aria-current', 'page');

      const workspace = document.getElementById('setup-view');
      const calibration = document.getElementById('calibration-view');
      const surface = document.getElementById('surface-view');
      const vision = document.getElementById('vision-view');
      const metrology = document.getElementById('metrology-view');
      const history = document.getElementById('history-view');
      const reports = document.getElementById('reports-view');
      const inspection = document.querySelector('.workspace-grid');
      if (workspace) workspace.hidden = workflow !== 'setup';
      if (calibration) calibration.hidden = workflow !== 'calibration';
      if (surface) surface.hidden = workflow !== 'surface';
      if (vision) vision.hidden = workflow !== 'vision';
      if (metrology) metrology.hidden = workflow !== 'metrology';
      if (history) history.hidden = workflow !== 'history';
      if (reports) reports.hidden = workflow !== 'reports';
      if (inspection) inspection.hidden = workflow !== 'inspection';

      if (workflow === 'calibration') loadCalibrationProfiles();
      if (workflow === 'history') loadHistoryView();
      if (workflow === 'reports') updateReportView();
    });
  });

  initSetupView();
  loadCalibrationProfiles();
  initHistoryAndReports();
}

function getApiBase() {
  return window.CV_CAD_API_BASE || 'http://localhost:8000';
}

function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (window.__CV_CAD_API_KEY__) headers.set('X-API-Key', window.__CV_CAD_API_KEY__);
  return fetch(url, { ...options, headers });
}

function setStatus(element, text, status = '') {
  if (!element) return;
  element.textContent = text;
  element.className = `workflow-status${status ? ` ${status}` : ''}`;
}

function initSetupView() {
  const tolMain = document.getElementById('tol-slider');
  const tolSetup = document.getElementById('setup-tolerance');
  const tolLabel = document.getElementById('setup-tolerance-value');
  const partMain = document.getElementById('part-select');
  const partSetup = document.getElementById('setup-part-select');
  const backendStatus = document.getElementById('setup-backend-status');

  apiFetch(`${getApiBase()}/api/health`)
    .then((response) => {
      if (!response.ok) throw new Error('Backend unavailable');
      return response.json();
    })
    .then((health) => {
      setStatus(backendStatus, `Online · ${health.device || 'CPU'} · ${health.active_cad || 'default sandbox'}`, 'pass');
      const cadName = document.getElementById('setup-cad-name');
      if (cadName) cadName.textContent = health.active_cad || 'Default sandbox reference';
    })
    .catch((error) => setStatus(backendStatus, error.message, 'fail'));

  if (tolSetup && tolMain) {
    tolSetup.addEventListener('input', () => {
      tolMain.value = tolSetup.value;
      if (tolLabel) tolLabel.textContent = `${Number(tolSetup.value).toFixed(2)} mm`;
      document.getElementById('tol-val').textContent = Number(tolSetup.value).toFixed(2);
    });
  }

  if (partSetup && partMain) {
    partSetup.addEventListener('change', () => {
      partMain.value = partSetup.value;
    });
  }

  document.getElementById('setup-run-scan')?.addEventListener('click', () => {
    document.getElementById('scan-btn')?.click();
  });
  document.getElementById('setup-auto-id')?.addEventListener('click', () => {
    document.getElementById('auto-id-btn')?.click();
  });

  const cadUpload = document.getElementById('setup-cad-upload');
  cadUpload?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const cadName = document.getElementById('setup-cad-name');
    setStatus(document.getElementById('setup-backend-status'), 'Uploading reference CAD...');

    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await apiFetch(`${getApiBase()}/api/cad/upload`, {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.detail || `${response.status} ${response.statusText}`);
      }
      const uploaded = await response.json();
      if (cadName) cadName.textContent = `${uploaded.filename} · ${uploaded.points.toLocaleString()} points`;
      setStatus(document.getElementById('setup-backend-status'), 'CAD uploaded successfully', 'pass');
      document.getElementById('scan-btn')?.click();
    } catch (error) {
      setStatus(document.getElementById('setup-backend-status'), error.message, 'fail');
    } finally {
      event.target.value = '';
    }
  });
}

async function loadCalibrationProfiles() {
  const list = document.getElementById('cal-profile-list');
  const activeStatus = document.getElementById('calibration-active-status');
  if (!list) return;

  try {
    const response = await apiFetch(`${getApiBase()}/api/calibration`);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const data = await response.json();
    list.replaceChildren();

    if (data.active) {
      setStatus(activeStatus, `${data.active.name} active`, 'pass');
    } else {
      setStatus(activeStatus, 'No active profile');
    }

    const setupStatus = document.getElementById('setup-calibration-status');
    if (setupStatus) {
      setStatus(setupStatus, data.active ? `${data.active.name} · Scale applied` : 'No active profile · Measurements not scaled', data.active ? 'pass' : '');
    }

    if (!data.items.length) {
      const empty = document.createElement('span');
      empty.className = 'profile-meta';
      empty.textContent = 'No calibration profiles saved yet.';
      list.append(empty);
      return;
    }

    data.items.forEach((profile) => {
      const row = document.createElement('div');
      row.className = `profile-row${profile.active ? ' active' : ''}`;

      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = profile.name;
      const meta = document.createElement('div');
      meta.className = 'profile-meta';
      meta.textContent = `${profile.sensor_type} · ${profile.fixture_name} · RMSE ${Number(profile.icp_rmse).toFixed(3)} mm · ${profile.status}`;
      details.append(name, meta);

      const activate = document.createElement('button');
      activate.type = 'button';
      activate.className = 'px-3 py-2 rounded bg-slate-800 border border-slate-700 text-xs';
      activate.textContent = profile.active ? 'Active' : 'Activate';
      activate.disabled = profile.active || profile.status !== 'PASS';
      activate.addEventListener('click', () => activateCalibrationProfile(profile.id));

      row.append(details, activate);
      list.append(row);
    });
  } catch (error) {
    list.textContent = '';
    const empty = document.createElement('span');
    empty.className = 'profile-meta';
    empty.textContent = `Unable to load calibration profiles: ${error.message}`;
    list.append(empty);
  }
}

async function activateCalibrationProfile(profileId) {
  const activeStatus = document.getElementById('calibration-active-status');
  try {
    const response = await apiFetch(`${getApiBase()}/api/calibration/${profileId}/activate`, {
      method: 'POST',
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.detail || `${response.status} ${response.statusText}`);
    }
    await loadCalibrationProfiles();
  } catch (error) {
    setStatus(activeStatus, error.message, 'fail');
  }
}

document.getElementById('cal-save')?.addEventListener('click', async () => {
  const result = document.getElementById('cal-result');
  const payload = {
    name: document.getElementById('cal-name').value.trim(),
    sensor_type: document.getElementById('cal-sensor').value,
    fixture_name: document.getElementById('cal-fixture').value.trim(),
    expected_dimension_mm: Number(document.getElementById('cal-expected').value),
    measured_dimension_mm: Number(document.getElementById('cal-measured').value),
    icp_fitness: Number(document.getElementById('cal-fitness').value),
    icp_rmse: Number(document.getElementById('cal-rmse').value),
    reprojection_error_px: Number(document.getElementById('cal-reprojection').value),
  };

  try {
    const response = await apiFetch(`${getApiBase()}/api/calibration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.detail || `${response.status} ${response.statusText}`);
    }
    const profile = await response.json();
    setStatus(result, `${profile.status} · RMSE ${Number(profile.icp_rmse).toFixed(3)} mm`, profile.status === 'PASS' ? 'pass' : 'fail');
    await loadCalibrationProfiles();
  } catch (error) {
    setStatus(result, error.message, 'fail');
  }
});

let historyItems = [];

async function loadHistoryView() {
  const status = document.getElementById('history-status');
  const body = document.getElementById('history-table-body');
  if (!body) return;

  try {
    const response = await apiFetch(`${getApiBase()}/api/history?limit=50`);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    const data = await response.json();
    historyItems = data.items || [];
    setStatus(status, `${historyItems.length} records`, historyItems.length ? 'pass' : '');
    renderHistoryTable();
  } catch (error) {
    setStatus(status, error.message, 'fail');
    body.replaceChildren();
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'History unavailable while the backend is offline.';
    row.append(cell);
    body.append(row);
  }
}

function renderHistoryTable() {
  const body = document.getElementById('history-table-body');
  const search = document.getElementById('history-search')?.value.trim().toLowerCase() || '';
  const statusFilter = document.getElementById('history-status-filter')?.value || '';
  if (!body) return;

  const filtered = historyItems.filter((item) => {
    const matchesSearch = !search || String(item.part_name || '').toLowerCase().includes(search);
    const matchesStatus = !statusFilter || item.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  body.replaceChildren();
  if (!filtered.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.textContent = 'No inspection records match the current filters.';
    row.append(cell);
    body.append(row);
    return;
  }

  filtered.forEach((item) => {
    const row = document.createElement('tr');
    row.style.cursor = 'pointer';
    row.addEventListener('click', () => {
      const inspection = document.querySelector('.workflow-item[data-workflow="inspection"]');
      inspection?.click();
    });

    const timestamp = document.createElement('td');
    timestamp.textContent = item.timestamp ? new Date(item.timestamp).toLocaleString() : '--';
    const part = document.createElement('td');
    part.textContent = item.part_name || '--';
    const status = document.createElement('td');
    status.textContent = item.status || '--';
    status.className = item.status === 'PASS' ? 'history-status-pass' : 'history-status-fail';
    const rms = document.createElement('td');
    rms.textContent = `${Number(item.rms_deviation_mm).toFixed(4)} mm`;
    const tolerance = document.createElement('td');
    tolerance.textContent = `${Number(item.in_tolerance_pct).toFixed(2)}%`;
    const flatness = document.createElement('td');
    flatness.textContent = `${Number(item.flatness_mm).toFixed(4)} mm`;
    row.append(timestamp, part, status, rms, tolerance, flatness);
    body.append(row);
  });
}

function updateReportView() {
  const report = window.__cvCadLatestReport;
  const status = document.getElementById('report-status');
  if (!report) {
    setStatus(status, 'No current report');
    return;
  }

  setStatus(status, `${report.status || 'READY'} report`, report.status === 'PASS' ? 'pass' : 'fail');
  document.getElementById('report-timestamp').textContent = `Timestamp: ${new Date().toLocaleString()}`;
  document.getElementById('report-pass-fail').textContent = report.status || 'READY';
  document.getElementById('report-pass-fail').className = `workflow-status ${report.status === 'PASS' ? 'pass' : 'fail'}`;
  document.getElementById('report-rms').textContent = `${report.rms_deviation_mm} mm`;
  document.getElementById('report-tolerance').textContent = `${report.in_tolerance_pct}%`;
  document.getElementById('report-defects').textContent = `${report.defects_count ?? '--'}`;
  document.getElementById('report-part').textContent =
    document.getElementById('part-select')?.selectedOptions?.[0]?.textContent || '--';
}

function initHistoryAndReports() {
  document.getElementById('history-search')?.addEventListener('input', renderHistoryTable);
  document.getElementById('history-status-filter')?.addEventListener('change', renderHistoryTable);
  document.getElementById('history-refresh')?.addEventListener('click', loadHistoryView);

  document.getElementById('report-json')?.addEventListener('click', () => document.getElementById('export-btn')?.click());
  document.getElementById('report-csv')?.addEventListener('click', () => document.getElementById('export-csv-btn')?.click());
  document.getElementById('report-stl')?.addEventListener('click', () => document.getElementById('export-stl-btn')?.click());
  document.getElementById('report-print')?.addEventListener('click', () => document.getElementById('export-pdf-btn')?.click());
}
