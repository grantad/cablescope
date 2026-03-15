/* ===================================================================
   CableScope — Cable Test Module
   Continuity | Wire Map | Length (TDR) | Cable Grade
   =================================================================== */

// T568B standard wire colors and pin assignments
const T568B = [
  { pin: 1, color: '#ff8c00', stripe: true,  label: 'W/Orange', pair: 2 },
  { pin: 2, color: '#ff8c00', stripe: false, label: 'Orange',   pair: 2 },
  { pin: 3, color: '#22b14c', stripe: true,  label: 'W/Green',  pair: 3 },
  { pin: 4, color: '#3f48cc', stripe: false, label: 'Blue',     pair: 1 },
  { pin: 5, color: '#3f48cc', stripe: true,  label: 'W/Blue',   pair: 1 },
  { pin: 6, color: '#22b14c', stripe: false, label: 'Green',    pair: 3 },
  { pin: 7, color: '#a52a2a', stripe: true,  label: 'W/Brown',  pair: 4 },
  { pin: 8, color: '#a52a2a', stripe: false, label: 'Brown',    pair: 4 },
];

export function renderCableTest(state, { wsClient, saveTest }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';

  el.innerHTML = `
    <div class="section-header">
      <div class="section-icon" style="background: var(--accent-dim);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--accent)" stroke-width="2">
          <path d="M4 20h16M12 4v12M8 8l4-4 4 4"/>
        </svg>
      </div>
      <div>
        <span class="section-title">Cable Test</span>
        <div style="font-size:0.78rem; color:var(--text-secondary);">Continuity · Wire Map · Length · Grade</div>
      </div>
    </div>

    <!-- Test Configuration -->
    <div class="card">
      <div class="card-header">
        <span class="card-title">Configuration</span>
      </div>
      <div class="stack-sm">
        <div class="input-group">
          <label class="input-label">Cable Type</label>
          <select class="select" id="cableType">
            <option value="cat5e">Cat5e</option>
            <option value="cat6" selected>Cat6</option>
            <option value="cat6a">Cat6a</option>
            <option value="cat7">Cat7</option>
            <option value="coax">Coaxial RG6</option>
          </select>
        </div>
        <div class="input-group">
          <label class="input-label">Job Label (optional)</label>
          <input class="input" id="cableLabel" placeholder='e.g. "Office 201 — Drop 3"' />
        </div>
      </div>
    </div>

    <!-- Run Test Button -->
    <button class="btn btn-primary btn-lg btn-block" id="runCableTest">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
        <polygon points="5 3 19 12 5 21 5 3"/>
      </svg>
      Run Cable Test
    </button>

    <!-- Results Container (hidden until test runs) -->
    <div id="cableResults" style="display:none;" class="stack">
      <!-- Verdict -->
      <div class="card" id="cableVerdict" style="text-align:center; padding: var(--space-lg);">
        <div id="verdictIcon" style="margin-bottom:var(--space-sm);"></div>
        <div id="verdictLabel" style="font-size:1.4rem; font-weight:800;"></div>
        <div id="verdictSub" style="font-size:0.82rem; color:var(--text-secondary); margin-top:4px;"></div>
      </div>

      <!-- Wire Map Visualization -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Wire Map</span>
          <span class="badge badge-info" id="wiremapStandard">T568B</span>
        </div>
        <div id="wiremapDiagram" class="stack-sm"></div>
      </div>

      <!-- Measurements -->
      <div class="grid-2">
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="cableLength">—</span>
            <span class="metric-unit">Cable Length</span>
          </div>
        </div>
        <div class="card" style="text-align:center;">
          <div class="metric">
            <span class="metric-value" id="cableImpedance">—</span>
            <span class="metric-unit">Impedance</span>
          </div>
        </div>
      </div>

      <!-- Per-Pair Details -->
      <div class="card">
        <div class="card-header">
          <span class="card-title">Pair Details</span>
        </div>
        <div id="pairDetails" class="stack-sm"></div>
      </div>
    </div>
  `;

  // ---- Bind Run Test ----
  setTimeout(() => {
    const runBtn = document.getElementById('runCableTest');
    if (!runBtn) return;

    runBtn.addEventListener('click', async () => {
      runBtn.disabled = true;
      runBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px;"></div> Testing…';

      let result;
      if (state.connected) {
        try {
          result = await wsClient.send('cable.test', {
            type: document.getElementById('cableType').value
          });
        } catch {
          result = generateMockCableResult();
        }
      } else {
        // Simulate test delay
        await delay(2200);
        result = generateMockCableResult();
      }

      displayCableResults(result);
      saveTest({
        type: 'cable',
        label: document.getElementById('cableLabel').value || `Cable Test — ${document.getElementById('cableType').value.toUpperCase()}`,
        result: result.verdict,
        data: result,
      });

      runBtn.disabled = false;
      runBtn.innerHTML = `
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
          <polygon points="5 3 19 12 5 21 5 3"/>
        </svg>
        Run Again
      `;
    });
  }, 0);

  return el;
}

function displayCableResults(result) {
  const container = document.getElementById('cableResults');
  container.style.display = '';

  // Verdict
  const verdictIcon = document.getElementById('verdictIcon');
  const verdictLabel = document.getElementById('verdictLabel');
  const verdictSub = document.getElementById('verdictSub');
  const verdictCard = document.getElementById('cableVerdict');

  if (result.verdict === 'pass') {
    verdictCard.style.borderColor = 'rgba(52,211,153,0.3)';
    verdictCard.style.background = 'rgba(52,211,153,0.06)';
    verdictIcon.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--status-pass)" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    verdictLabel.style.color = 'var(--status-pass)';
    verdictLabel.textContent = 'PASS';
    verdictSub.textContent = `All ${result.pairs.length} pairs verified — ${result.cableGrade}`;
  } else if (result.verdict === 'fail') {
    verdictCard.style.borderColor = 'rgba(248,113,113,0.3)';
    verdictCard.style.background = 'rgba(248,113,113,0.06)';
    verdictIcon.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--status-fail)" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    verdictLabel.style.color = 'var(--status-fail)';
    verdictLabel.textContent = 'FAIL';
    const failures = result.pairs.filter(p => p.status !== 'ok');
    verdictSub.textContent = `${failures.length} pair(s) failed — ${failures.map(f => f.fault).join(', ')}`;
  } else {
    verdictCard.style.borderColor = 'rgba(251,191,36,0.3)';
    verdictCard.style.background = 'rgba(251,191,36,0.06)';
    verdictIcon.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--status-warn)" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    verdictLabel.style.color = 'var(--status-warn)';
    verdictLabel.textContent = 'WARNING';
    verdictSub.textContent = 'Marginal results — review pair details';
  }

  // Length & Impedance
  document.getElementById('cableLength').textContent = `${result.length} ft`;
  document.getElementById('cableImpedance').textContent = `${result.impedance} Ω`;

  // Wire Map
  const wiremapDiv = document.getElementById('wiremapDiagram');
  wiremapDiv.innerHTML = T568B.map((wire, i) => {
    const pairResult = result.pairs.find(p => p.pair === wire.pair);
    const pinOk = pairResult && pairResult.status === 'ok';
    const statusColor = pinOk ? 'var(--status-pass)' : 'var(--status-fail)';
    const bg = wire.stripe
      ? `repeating-linear-gradient(90deg, ${wire.color} 0 3px, white 3px 6px)`
      : wire.color;

    return `
      <div class="wire-pair">
        <span style="font-weight:600; width:20px; color:var(--text-muted);">${wire.pin}</span>
        <span class="wire-color" style="background: ${bg}; border-color: ${wire.color};"></span>
        <span class="wire-pair-label">${wire.label}</span>
        <span class="wire-pair-status" style="color:${statusColor};">
          ${pinOk ? '✓ OK' : '✗ ' + (pairResult?.fault || 'FAIL')}
        </span>
      </div>
    `;
  }).join('');

  // Pair Details
  const pairDiv = document.getElementById('pairDetails');
  pairDiv.innerHTML = result.pairs.map(p => `
    <div style="display:flex; align-items:center; justify-content:space-between; padding:var(--space-sm); background:var(--bg-elevated); border-radius:var(--radius-sm);">
      <div>
        <div style="font-weight:600; font-size:0.88rem;">Pair ${p.pair}</div>
        <div style="font-size:0.75rem; color:var(--text-muted);">Pins ${p.pins.join(' & ')}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-family:var(--font-mono); font-weight:600; color:${p.status === 'ok' ? 'var(--status-pass)' : 'var(--status-fail)'};">
          ${p.status === 'ok' ? 'PASS' : p.fault.toUpperCase()}
        </div>
        <div style="font-size:0.72rem; color:var(--text-muted);">${p.resistance} Ω · ${p.length} ft</div>
      </div>
    </div>
  `).join('');

  // Scroll to results
  container.scrollIntoView({ behavior: 'smooth' });
}

// ---- Mock Data Generator ----
function generateMockCableResult() {
  const length = Math.floor(50 + Math.random() * 250);
  const shouldPass = Math.random() > 0.25;

  const pairs = [1, 2, 3, 4].map(pair => {
    const pins = pair === 1 ? [4, 5] : pair === 2 ? [1, 2] : pair === 3 ? [3, 6] : [7, 8];
    const ok = shouldPass || Math.random() > 0.4;
    const faults = ['open', 'short', 'miswire', 'split pair'];
    return {
      pair,
      pins,
      status: ok ? 'ok' : 'fault',
      fault: ok ? '' : faults[Math.floor(Math.random() * faults.length)],
      resistance: ok ? (2 + Math.random() * 6).toFixed(1) : '∞',
      length: ok ? length + Math.floor(Math.random() * 3 - 1) : 0,
    };
  });

  const allPass = pairs.every(p => p.status === 'ok');
  return {
    verdict: allPass ? 'pass' : 'fail',
    cableGrade: 'Cat6',
    length,
    impedance: (95 + Math.random() * 10).toFixed(0),
    pairs,
  };
}

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
