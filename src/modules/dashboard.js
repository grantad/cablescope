/* ===================================================================
   CableScope — Dashboard Module
   At-a-glance status, quick-launch, recent tests
   =================================================================== */

export function renderDashboard(state, { navigate }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';

  const recentTests = state.testHistory.slice(0, 5);

  el.innerHTML = `
    <!-- Hero Status Card -->
    <div class="card card-glass" style="
      background: linear-gradient(135deg, rgba(34,211,238,0.08), rgba(129,140,248,0.06));
      border-color: rgba(34,211,238,0.15);
    ">
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom: var(--space-md);">
        <div>
          <h2 style="font-size:1.2rem; font-weight:800; margin-bottom:4px;">Ready to Test</h2>
          <p style="font-size:0.82rem; color:var(--text-secondary);">
            ${state.connected
              ? `Connected to ${state.deviceInfo?.name || 'Raspberry Pi'}`
              : 'No device connected — running in demo mode'}
          </p>
        </div>
        <div class="progress-ring">
          <svg width="52" height="52">
            <circle class="progress-ring-bg" cx="26" cy="26" r="22" fill="none" stroke-width="4"/>
            <circle class="progress-ring-fill" cx="26" cy="26" r="22" fill="none"
              stroke="${state.connected ? 'var(--status-pass)' : 'var(--accent)'}"
              stroke-width="4"
              stroke-dasharray="${2 * Math.PI * 22}"
              stroke-dashoffset="0"/>
          </svg>
          <span class="progress-ring-text" style="font-size:0.7rem; color:var(--accent);">
            ${state.connected ? '✓' : 'SIM'}
          </span>
        </div>
      </div>
      <div class="grid-4" style="text-align:center;">
        <div class="metric">
          <span class="metric-value" style="font-size:1.3rem;">${recentTests.length}</span>
          <span class="metric-unit">Today</span>
        </div>
        <div class="metric">
          <span class="metric-value pass" style="font-size:1.3rem;">${recentTests.filter(t => t.result === 'pass').length}</span>
          <span class="metric-unit">Pass</span>
        </div>
        <div class="metric">
          <span class="metric-value fail" style="font-size:1.3rem;">${recentTests.filter(t => t.result === 'fail').length}</span>
          <span class="metric-unit">Fail</span>
        </div>
        <div class="metric">
          <span class="metric-value warn" style="font-size:1.3rem;">${recentTests.filter(t => t.result === 'warn').length}</span>
          <span class="metric-unit">Warn</span>
        </div>
      </div>
    </div>

    <!-- Quick Launch -->
    <div class="section-header">
      <div class="section-icon" style="background: var(--accent-dim);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
        </svg>
      </div>
      <span class="section-title">Quick Launch</span>
    </div>
    <div class="quick-launch">
      <button class="quick-launch-btn" data-navigate="cable-test">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 20h16M12 4v12M8 8l4-4 4 4"/>
        </svg>
        Cable Test
      </button>
      <button class="quick-launch-btn" data-navigate="network-test">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"/><path d="M2 12h20"/>
        </svg>
        Network Test
      </button>
      <button class="quick-launch-btn" data-navigate="fiber-test">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3"/><path d="M12 2v20M2 12h20"/>
        </svg>
        Fiber Optic
      </button>
      <button class="quick-launch-btn" data-navigate="poe-test">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
        </svg>
        PoE Test
      </button>
    </div>

    <!-- Recent Tests -->
    <div class="section-header" style="margin-top: var(--space-sm);">
      <div class="section-icon" style="background: var(--status-info-bg);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--status-info)" stroke-width="2">
          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
        </svg>
      </div>
      <span class="section-title">Recent Tests</span>
    </div>
    <div class="card">
      ${recentTests.length === 0
        ? `<div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            <p>No tests yet. Run your first test to see results here.</p>
          </div>`
        : recentTests.map(t => `
          <div class="test-row">
            <div class="test-row-icon" style="background: ${resultBg(t.result)};">
              ${testTypeIcon(t.type)}
            </div>
            <div class="test-row-info">
              <div class="test-row-title">${t.label || t.type}</div>
              <div class="test-row-sub">${formatTime(t.timestamp)}</div>
            </div>
            <div class="test-row-badge">
              <span class="badge badge-${t.result}">${t.result}</span>
            </div>
          </div>
        `).join('')}
    </div>

    <!-- Device Quick-Connect -->
    ${!state.connected ? `
    <button class="btn btn-secondary btn-block" data-navigate="device-manager" style="margin-top: var(--space-sm);">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>
      </svg>
      Connect Raspberry Pi
    </button>` : ''}
  `;

  return el;
}

function resultBg(result) {
  const map = { pass: 'var(--status-pass-bg)', fail: 'var(--status-fail-bg)', warn: 'var(--status-warn-bg)' };
  return map[result] || 'var(--status-info-bg)';
}

function testTypeIcon(type) {
  const icons = {
    cable: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--accent)" stroke-width="2"><path d="M4 20h16M12 4v12M8 8l4-4 4 4"/></svg>',
    network: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--accent)" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/></svg>',
    fiber: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--fiber-1310)" stroke-width="2"><circle cx="12" cy="12" r="3"/></svg>',
    poe: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--poe-color)" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
  };
  return icons[type] || icons.cable;
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
