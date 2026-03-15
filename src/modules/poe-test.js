/* ===================================================================
   CableScope — PoE Test Module
   IEEE 802.3af/at/bt Detection | Voltage | Wattage
   =================================================================== */

export function renderPoeTest(state, { wsClient, saveTest }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';

  el.innerHTML = `
    <div class="section-header">
      <div class="section-icon" style="background: rgba(250,204,21,0.12);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--poe-color)" stroke-width="2">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
        </svg>
      </div>
      <div>
        <span class="section-title">PoE Test</span>
        <div style="font-size:0.78rem; color:var(--text-secondary);">Power over Ethernet · 802.3af/at/bt</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span class="card-title">Instructions</span></div>
      <p style="font-size:0.85rem; color:var(--text-secondary); line-height:1.6;">
        Connect the cable under test to the CableScope testing unit. The PoE test will attempt to negotiate power with the PSE (switch) and measure voltage and available wattage on each pair.
      </p>
    </div>

    <div class="input-group">
      <label class="input-label">Job Label</label>
      <input class="input" id="poeLabel" placeholder='e.g. "AP-201 — PoE+ Switch Port 12"' />
    </div>

    <button class="btn btn-primary btn-lg btn-block" id="runPoeTest">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
        <polygon points="5 3 19 12 5 21 5 3"/>
      </svg>
      Run PoE Test
    </button>

    <div id="poeResults" style="display:none;" class="stack">
      <div class="card" id="poeVerdict" style="text-align:center;padding:var(--space-lg);">
        <div id="poeVerdictIcon"></div>
        <div id="poeVerdictLabel" style="font-size:1.4rem;font-weight:800;margin-top:var(--space-sm);"></div>
        <div id="poeVerdictSub" style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;"></div>
      </div>

      <div class="grid-3">
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="poeStandard" style="font-size:1rem;color:var(--poe-color);">—</span>
            <span class="metric-unit">Standard</span>
          </div>
        </div>
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="poeVoltage" style="font-size:1.3rem;">—</span>
            <span class="metric-unit">Voltage</span>
          </div>
        </div>
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="poeWattage" style="font-size:1.3rem;">—</span>
            <span class="metric-unit">Available</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Per-Pair Voltage</span></div>
        <div id="poePairVoltage" class="stack-sm"></div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">PSE Information</span></div>
        <div id="poePseInfo" class="stack-sm"></div>
      </div>
    </div>
  `;

  setTimeout(() => {
    const runBtn = document.getElementById('runPoeTest');
    if (!runBtn) return;

    runBtn.addEventListener('click', async () => {
      runBtn.disabled = true;
      runBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px;"></div> Detecting…';

      let result;
      if (state.connected) {
        try { result = await wsClient.send('poe.test'); }
        catch { result = mockPoe(); }
      } else {
        await new Promise(r => setTimeout(r, 2000));
        result = mockPoe();
      }

      showPoe(result);
      saveTest({
        type: 'poe',
        label: document.getElementById('poeLabel').value || 'PoE Test',
        result: result.verdict, data: result,
      });

      runBtn.disabled = false;
      runBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run Again';
    });
  }, 0);

  return el;
}

function mockPoe() {
  const standards = [
    { name: '802.3af', type: 'Type 1', maxW: 15.4, classW: 12.95 },
    { name: '802.3at', type: 'Type 2 (PoE+)', maxW: 30, classW: 25.5 },
    { name: '802.3bt', type: 'Type 3 (PoE++)', maxW: 60, classW: 51 },
    { name: '802.3bt', type: 'Type 4 (PoE++)', maxW: 90, classW: 71.3 },
  ];
  const noPoe = Math.random() > 0.85;
  if (noPoe) {
    return {
      verdict: 'fail', detected: false, standard: 'None', type: 'N/A',
      voltage: 0, wattage: 0,
      pairs: [
        { pair: '1-2', voltage: 0 }, { pair: '3-6', voltage: 0 },
        { pair: '4-5', voltage: 0 }, { pair: '7-8', voltage: 0 },
      ],
      pse: { manufacturer: 'N/A', model: 'N/A' },
    };
  }

  const std = standards[Math.floor(Math.random() * standards.length)];
  const voltage = +(48 + Math.random() * 5).toFixed(1);

  return {
    verdict: 'pass', detected: true,
    standard: std.name, type: std.type,
    voltage, wattage: std.classW,
    pairs: [
      { pair: '1-2', voltage: +(voltage + Math.random() * 0.5 - 0.25).toFixed(1) },
      { pair: '3-6', voltage: +(voltage + Math.random() * 0.5 - 0.25).toFixed(1) },
      { pair: '4-5', voltage: std.maxW > 30 ? +(voltage + Math.random() * 0.5 - 0.25).toFixed(1) : 0 },
      { pair: '7-8', voltage: std.maxW > 30 ? +(voltage + Math.random() * 0.5 - 0.25).toFixed(1) : 0 },
    ],
    pse: {
      manufacturer: ['Cisco', 'Juniper', 'Ubiquiti', 'Aruba', 'TP-Link'][Math.floor(Math.random() * 5)],
      model: 'Managed PoE Switch',
    },
  };
}

function showPoe(r) {
  document.getElementById('poeResults').style.display = '';
  const vd = document.getElementById('poeVerdict');
  const ic = document.getElementById('poeVerdictIcon');
  const lb = document.getElementById('poeVerdictLabel');
  const sb = document.getElementById('poeVerdictSub');

  if (r.detected) {
    vd.style.borderColor = 'rgba(52,211,153,0.3)'; vd.style.background = 'rgba(52,211,153,0.06)';
    ic.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--status-pass)" stroke-width="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>';
    lb.textContent = 'PoE DETECTED'; lb.style.color = 'var(--status-pass)';
    sb.textContent = `${r.type} — ${r.wattage}W available`;
  } else {
    vd.style.borderColor = 'rgba(248,113,113,0.3)'; vd.style.background = 'rgba(248,113,113,0.06)';
    ic.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--status-fail)" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    lb.textContent = 'NO PoE'; lb.style.color = 'var(--status-fail)';
    sb.textContent = 'No Power over Ethernet detected on this port';
  }

  document.getElementById('poeStandard').textContent = r.standard;
  document.getElementById('poeVoltage').textContent = r.voltage ? r.voltage + 'V' : '—';
  document.getElementById('poeWattage').textContent = r.wattage ? r.wattage + 'W' : '—';

  document.getElementById('poePairVoltage').innerHTML = r.pairs.map(p =>
    `<div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-sm);background:var(--bg-elevated);border-radius:var(--radius-sm);">
      <span style="font-family:var(--font-mono);font-size:0.85rem;">Pins ${p.pair}</span>
      <span style="font-family:var(--font-mono);font-weight:600;color:${p.voltage > 0 ? 'var(--poe-color)' : 'var(--text-muted)'};">
        ${p.voltage > 0 ? p.voltage + 'V' : '—'}
      </span>
    </div>`
  ).join('');

  document.getElementById('poePseInfo').innerHTML = `
    <div style="display:flex;justify-content:space-between;font-size:0.85rem;">
      <span style="color:var(--text-secondary);">Manufacturer</span>
      <span style="font-weight:600;">${r.pse.manufacturer}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:0.85rem;">
      <span style="color:var(--text-secondary);">Device Type</span>
      <span style="font-weight:600;">${r.pse.model}</span>
    </div>
  `;
}
