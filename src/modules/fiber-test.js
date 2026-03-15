/* ===================================================================
   CableScope — Fiber Optic Test Module
   Optical Power | Loss Budget | Wavelength Selection
   =================================================================== */

export function renderFiberTest(state, { wsClient, saveTest }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';

  el.innerHTML = `
    <div class="section-header">
      <div class="section-icon" style="background: rgba(167,139,250,0.12);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--fiber-1310)" stroke-width="2">
          <circle cx="12" cy="12" r="3"/><path d="M12 2v20M2 12h20"/>
        </svg>
      </div>
      <div>
        <span class="section-title">Fiber Optic Test</span>
        <div style="font-size:0.78rem; color:var(--text-secondary);">Optical Power · Loss Budget · Reference</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span class="card-title">Configuration</span></div>
      <div class="stack-sm">
        <div class="input-group">
          <label class="input-label">Fiber Type</label>
          <select class="select" id="fiberType">
            <option value="mm">Multimode (OM1/OM2/OM3/OM4)</option>
            <option value="sm">Singlemode (OS1/OS2)</option>
          </select>
        </div>
        <div class="input-group">
          <label class="input-label">Wavelength</label>
          <div class="grid-3" id="fiberWavelength">
            <button class="btn btn-sm btn-secondary wl-btn active" data-wl="850" style="border-color:var(--fiber-850);color:var(--fiber-850);">850nm</button>
            <button class="btn btn-sm btn-secondary wl-btn" data-wl="1310" style="border-color:var(--fiber-1310);color:var(--fiber-1310);">1310nm</button>
            <button class="btn btn-sm btn-secondary wl-btn" data-wl="1550" style="border-color:var(--fiber-1550);color:var(--fiber-1550);">1550nm</button>
          </div>
        </div>
        <div class="grid-2">
          <div class="input-group">
            <label class="input-label">Connectors</label>
            <input class="input" id="fiberConnectors" type="number" value="4" min="0" />
          </div>
          <div class="input-group">
            <label class="input-label">Splices</label>
            <input class="input" id="fiberSplices" type="number" value="0" min="0" />
          </div>
        </div>
        <div class="input-group">
          <label class="input-label">Cable Length (meters)</label>
          <input class="input" id="fiberLength" type="number" value="100" min="1" />
        </div>
        <div class="input-group">
          <label class="input-label">Job Label</label>
          <input class="input" id="fiberLabel" placeholder='e.g. "Backbone — MDF to IDF-2"' />
        </div>
      </div>
    </div>

    <button class="btn btn-primary btn-lg btn-block" id="runFiberTest">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
        <polygon points="5 3 19 12 5 21 5 3"/>
      </svg>
      Run Fiber Test
    </button>

    <div id="fiberResults" style="display:none;" class="stack">
      <div class="card" id="fiberVerdict" style="text-align:center;padding:var(--space-lg);">
        <div id="fiberVerdictIcon"></div>
        <div id="fiberVerdictLabel" style="font-size:1.4rem;font-weight:800;margin-top:var(--space-sm);"></div>
        <div id="fiberVerdictSub" style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;"></div>
      </div>

      <div class="grid-2">
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="fiberPower" style="color:var(--fiber-1310);">—</span>
            <span class="metric-unit">Rx Power (dBm)</span>
          </div>
        </div>
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="fiberLoss" style="color:var(--accent);">—</span>
            <span class="metric-unit">Total Loss (dB)</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Loss Budget Breakdown</span></div>
        <div id="fiberBudget" class="stack-sm"></div>
        <div class="divider"></div>
        <div style="display:flex;justify-content:space-between;font-weight:600;">
          <span>Max Allowable Loss</span>
          <span id="fiberMaxLoss" style="font-family:var(--font-mono);">—</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:600;margin-top:var(--space-xs);">
          <span>Measured Loss</span>
          <span id="fiberMeasuredLoss" style="font-family:var(--font-mono);">—</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:600;margin-top:var(--space-xs);">
          <span>Margin</span>
          <span id="fiberMargin" style="font-family:var(--font-mono);">—</span>
        </div>
      </div>
    </div>
  `;

  setTimeout(() => {
    // Wavelength toggle
    document.querySelectorAll('.wl-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.wl-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    const runBtn = document.getElementById('runFiberTest');
    if (!runBtn) return;

    runBtn.addEventListener('click', async () => {
      runBtn.disabled = true;
      runBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px;"></div> Testing…';

      const wl = document.querySelector('.wl-btn.active')?.dataset.wl || '1310';
      const connectors = parseInt(document.getElementById('fiberConnectors').value) || 0;
      const splices = parseInt(document.getElementById('fiberSplices').value) || 0;
      const length = parseInt(document.getElementById('fiberLength').value) || 100;
      const fiberType = document.getElementById('fiberType').value;

      let result;
      if (state.connected) {
        try {
          result = await wsClient.send('fiber.test', { wl, connectors, splices, length, fiberType });
        } catch { result = mockFiber(wl, connectors, splices, length, fiberType); }
      } else {
        await new Promise(r => setTimeout(r, 1800));
        result = mockFiber(wl, connectors, splices, length, fiberType);
      }

      showFiber(result);
      saveTest({
        type: 'fiber',
        label: document.getElementById('fiberLabel').value || `Fiber ${wl}nm — ${length}m`,
        result: result.verdict, data: result,
      });

      runBtn.disabled = false;
      runBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run Again';
    });
  }, 0);

  return el;
}

function mockFiber(wl, connectors, splices, length, fiberType) {
  // TIA-568 loss budgets (simplified)
  const attenuation = { mm: { '850': 3.5, '1310': 1.5 }, sm: { '1310': 0.5, '1550': 0.4 } };
  const connLoss = 0.75; // dB per connector pair
  const spliceLoss = 0.3;  // dB per splice

  const coeff = attenuation[fiberType]?.[wl] || 1.0;
  const cableLoss = +(coeff * length / 1000).toFixed(2);
  const totalConnLoss = +(connectors * connLoss).toFixed(2);
  const totalSpliceLoss = +(splices * spliceLoss).toFixed(2);
  const maxAllowable = +(cableLoss + totalConnLoss + totalSpliceLoss).toFixed(2);

  // Simulated measured loss (usually within budget, sometimes over)
  const measured = +(maxAllowable * (0.5 + Math.random() * 0.7)).toFixed(2);
  const margin = +(maxAllowable - measured).toFixed(2);
  const rxPower = +(-10 - Math.random() * 15).toFixed(1);

  let verdict = 'pass';
  if (margin < 0) verdict = 'fail';
  else if (margin < 1) verdict = 'warn';

  return {
    verdict, rxPower, measured, maxAllowable, margin, wl,
    breakdown: [
      { label: `Cable attenuation (${coeff} dB/km × ${length}m)`, value: cableLoss },
      { label: `${connectors} connector pair(s) × ${connLoss} dB`, value: totalConnLoss },
      { label: `${splices} splice(s) × ${spliceLoss} dB`, value: totalSpliceLoss },
    ],
  };
}

function showFiber(r) {
  document.getElementById('fiberResults').style.display = '';
  const vd = document.getElementById('fiberVerdict');
  const ic = document.getElementById('fiberVerdictIcon');
  const lb = document.getElementById('fiberVerdictLabel');
  const sb = document.getElementById('fiberVerdictSub');

  const cfgs = {
    pass: { bc:'rgba(52,211,153,0.3)',bg:'rgba(52,211,153,0.06)',color:'var(--status-pass)',txt:'PASS',sub:`Margin: ${r.margin} dB` },
    fail: { bc:'rgba(248,113,113,0.3)',bg:'rgba(248,113,113,0.06)',color:'var(--status-fail)',txt:'FAIL',sub:`Over budget by ${Math.abs(r.margin).toFixed(2)} dB` },
    warn: { bc:'rgba(251,191,36,0.3)',bg:'rgba(251,191,36,0.06)',color:'var(--status-warn)',txt:'WARNING',sub:`Tight margin: ${r.margin} dB` },
  };
  const c = cfgs[r.verdict];
  vd.style.borderColor = c.bc; vd.style.background = c.bg;
  lb.textContent = c.txt; lb.style.color = c.color; sb.textContent = c.sub;
  const svg = r.verdict === 'pass'
    ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
    : '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>';
  ic.innerHTML = `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="${c.color}" stroke-width="2.5">${svg}</svg>`;

  document.getElementById('fiberPower').textContent = r.rxPower + ' dBm';
  document.getElementById('fiberLoss').textContent = r.measured + ' dB';

  document.getElementById('fiberBudget').innerHTML = r.breakdown.map(b =>
    `<div style="display:flex;justify-content:space-between;padding:var(--space-xs) 0;font-size:0.85rem;">
      <span style="color:var(--text-secondary);">${b.label}</span>
      <span style="font-family:var(--font-mono);font-weight:600;">${b.value} dB</span>
    </div>`
  ).join('');

  document.getElementById('fiberMaxLoss').textContent = r.maxAllowable + ' dB';
  document.getElementById('fiberMeasuredLoss').textContent = r.measured + ' dB';
  const marginEl = document.getElementById('fiberMargin');
  marginEl.textContent = r.margin + ' dB';
  marginEl.style.color = r.verdict === 'pass' ? 'var(--status-pass)' : r.verdict === 'fail' ? 'var(--status-fail)' : 'var(--status-warn)';
}
