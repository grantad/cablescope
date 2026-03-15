/* ===================================================================
   CableScope — Device Manager Module
   Raspberry Pi Discovery | Connection | Settings
   =================================================================== */

export function renderDeviceManager(state, { wsClient }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';

  const savedUrl = localStorage.getItem('cablescope_pi_url') || '';

  el.innerHTML = `
    <div class="section-header">
      <div class="section-icon" style="background: var(--accent-dim);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--accent)" stroke-width="2">
          <rect x="2" y="3" width="20" height="14" rx="2"/>
          <line x1="8" y1="21" x2="16" y2="21"/>
          <line x1="12" y1="17" x2="12" y2="21"/>
        </svg>
      </div>
      <div>
        <span class="section-title">Device Manager</span>
        <div style="font-size:0.78rem; color:var(--text-secondary);">Connect to Raspberry Pi bridge</div>
      </div>
    </div>

    <!-- Connection Status -->
    <div class="card" style="text-align:center; padding:var(--space-lg);">
      <div id="dmStatusIcon" style="margin-bottom:var(--space-sm);">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="1.5">
          <rect x="2" y="3" width="20" height="14" rx="2"/>
          <line x1="8" y1="21" x2="16" y2="21"/>
          <line x1="12" y1="17" x2="12" y2="21"/>
        </svg>
      </div>
      <div id="dmStatusLabel" style="font-size:1.1rem; font-weight:700; color:var(--text-muted);">
        ${state.connected ? 'Connected' : 'Not Connected'}
      </div>
      <div id="dmStatusSub" style="font-size:0.82rem; color:var(--text-secondary); margin-top:4px;">
        ${state.connected ? (state.deviceInfo?.name || 'Raspberry Pi') : 'Connect to a Pi to run hardware tests'}
      </div>
    </div>

    <!-- Manual Connection -->
    <div class="card">
      <div class="card-header"><span class="card-title">Manual Connection</span></div>
      <div class="stack-sm">
        <div class="input-group">
          <label class="input-label">Raspberry Pi Address</label>
          <input class="input" id="dmAddress" value="${savedUrl ? savedUrl.replace('ws://', '').replace(':8765', '') : ''}" placeholder="192.168.1.100" />
        </div>
        <div class="input-group">
          <label class="input-label">Port</label>
          <input class="input" id="dmPort" type="number" value="8765" />
        </div>
        <div class="grid-2">
          <button class="btn btn-primary btn-block" id="dmConnect">
            ${state.connected ? 'Reconnect' : 'Connect'}
          </button>
          <button class="btn btn-secondary btn-block" id="dmDisconnect" ${!state.connected ? 'disabled' : ''}>
            Disconnect
          </button>
        </div>
      </div>
    </div>

    <!-- Device Info (shown when connected) -->
    <div class="card" id="dmDeviceInfo" style="${state.connected ? '' : 'display:none;'}">
      <div class="card-header"><span class="card-title">Device Information</span></div>
      <div class="stack-sm" id="dmInfoList">
        ${state.deviceInfo ? deviceInfoRows(state.deviceInfo) : '<p style="color:var(--text-muted);font-size:0.85rem;">No device info available</p>'}
      </div>
    </div>

    <!-- Demo Mode -->
    <div class="card" style="border-color:rgba(34,211,238,0.15); background:rgba(34,211,238,0.04);">
      <div class="card-header">
        <span class="card-title" style="color:var(--accent);">🧪 Demo Mode</span>
      </div>
      <p style="font-size:0.85rem; color:var(--text-secondary); line-height:1.6;">
        All test modules work without a connected device using simulated data. This is useful for learning the interface, demonstrating to clients, or developing test procedures.
      </p>
    </div>

    <!-- Setup Guide -->
    <div class="card">
      <div class="card-header"><span class="card-title">Pi Bridge Setup</span></div>
      <div style="font-size:0.85rem; color:var(--text-secondary); line-height:1.7;">
        <p><strong>1.</strong> Install Python 3.9+ on your Raspberry Pi</p>
        <p><strong>2.</strong> Copy the <code style="background:var(--bg-elevated);padding:2px 6px;border-radius:4px;font-family:var(--font-mono);font-size:0.8rem;">pi-bridge/</code> folder to your Pi</p>
        <p><strong>3.</strong> Run: <code style="background:var(--bg-elevated);padding:2px 6px;border-radius:4px;font-family:var(--font-mono);font-size:0.8rem;">pip install -r requirements.txt</code></p>
        <p><strong>4.</strong> Start: <code style="background:var(--bg-elevated);padding:2px 6px;border-radius:4px;font-family:var(--font-mono);font-size:0.8rem;">python server.py</code></p>
        <p><strong>5.</strong> Enter the Pi's IP address above and connect</p>
      </div>
    </div>
  `;

  setTimeout(() => {
    const connectBtn = document.getElementById('dmConnect');
    const disconnectBtn = document.getElementById('dmDisconnect');

    if (connectBtn) {
      connectBtn.addEventListener('click', () => {
        const addr = document.getElementById('dmAddress').value.trim();
        const port = document.getElementById('dmPort').value.trim();
        if (!addr) return;
        const url = `ws://${addr}:${port}`;
        localStorage.setItem('cablescope_pi_url', url);
        wsClient.connect(url);
        connectBtn.innerHTML = '<div class="spinner" style="width:16px;height:16px;border-width:2px;"></div> Connecting…';
        connectBtn.disabled = true;
        setTimeout(() => {
          connectBtn.disabled = false;
          connectBtn.textContent = state.connected ? 'Reconnect' : 'Connect';
        }, 5000);
      });
    }

    if (disconnectBtn) {
      disconnectBtn.addEventListener('click', () => {
        wsClient.disconnect();
        localStorage.removeItem('cablescope_pi_url');
        document.getElementById('dmDeviceInfo').style.display = 'none';
        disconnectBtn.disabled = true;
      });
    }
  }, 0);

  return el;
}

function deviceInfoRows(info) {
  const rows = [
    ['Device Name', info.name || 'CableScope Pi Bridge'],
    ['Firmware', info.firmware || '1.0.0'],
    ['Hardware', info.hardware || 'Raspberry Pi 4 Model B'],
    ['Capabilities', (info.capabilities || ['cable','network','fiber','poe']).join(', ')],
    ['Uptime', info.uptime || '—'],
  ];
  return rows.map(([label, val]) =>
    `<div style="display:flex;justify-content:space-between;font-size:0.85rem;">
      <span style="color:var(--text-secondary);">${label}</span>
      <span style="font-weight:600;">${val}</span>
    </div>`
  ).join('');
}
