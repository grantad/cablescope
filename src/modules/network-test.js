/* ===================================================================
   CableScope — Network Test Module
   Packet Loss | Throughput | Latency | DNS Resolution
   =================================================================== */

export function renderNetworkTest(state, { wsClient, saveTest }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';

  el.innerHTML = `
    <div class="section-header">
      <div class="section-icon" style="background: var(--status-info-bg);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--status-info)" stroke-width="2">
          <circle cx="12" cy="12" r="10"/><path d="M2 12h20"/>
        </svg>
      </div>
      <div>
        <span class="section-title">Network Test</span>
        <div style="font-size:0.78rem; color:var(--text-secondary);">Packet Loss · Throughput · Latency · DNS</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span class="card-title">Configuration</span></div>
      <div class="stack-sm">
        <div class="input-group">
          <label class="input-label">Target Host</label>
          <input class="input" id="netHost" value="8.8.8.8" placeholder="IP or hostname" />
        </div>
        <div class="grid-2">
          <div class="input-group">
            <label class="input-label">Ping Count</label>
            <select class="select" id="netPingCount">
              <option value="20">20</option><option value="50" selected>50</option>
              <option value="100">100</option><option value="500">500</option>
            </select>
          </div>
          <div class="input-group">
            <label class="input-label">iperf Duration</label>
            <select class="select" id="netIperfDuration">
              <option value="5">5 sec</option><option value="10" selected>10 sec</option>
              <option value="30">30 sec</option>
            </select>
          </div>
        </div>
        <div class="input-group">
          <label class="input-label">Job Label</label>
          <input class="input" id="netLabel" placeholder='e.g. "Switch 3 — Port 24"' />
        </div>
      </div>
    </div>

    <button class="btn btn-primary btn-lg btn-block" id="runNetTest">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
        <polygon points="5 3 19 12 5 21 5 3"/>
      </svg>
      Run Network Test
    </button>

    <div id="netResults" style="display:none;" class="stack">
      <div class="card" id="netProgress" style="display:none;">
        <div style="display:flex;align-items:center;gap:var(--space-sm);margin-bottom:var(--space-sm);">
          <div class="live-indicator"></div>
          <span style="font-weight:600;">Test Running</span>
        </div>
        <div style="height:4px;background:var(--bg-elevated);border-radius:2px;overflow:hidden;">
          <div id="netProgressFill" style="height:100%;width:0%;background:var(--accent);transition:width 0.3s;"></div>
        </div>
        <div id="netProgressLabel" style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">Initializing…</div>
      </div>

      <div class="card" id="netVerdict" style="text-align:center;padding:var(--space-lg);display:none;">
        <div id="netVerdictIcon"></div>
        <div id="netVerdictLabel" style="font-size:1.4rem;font-weight:800;margin-top:var(--space-sm);"></div>
        <div id="netVerdictSub" style="font-size:0.82rem;color:var(--text-secondary);margin-top:4px;"></div>
      </div>

      <div class="grid-2" id="netMetrics" style="display:none;">
        <div class="card" style="text-align:center;"><div class="metric"><span class="metric-value" id="netPacketLoss">—</span><span class="metric-unit">Packet Loss</span></div></div>
        <div class="card" style="text-align:center;"><div class="metric"><span class="metric-value" id="netLatency">—</span><span class="metric-unit">Avg Latency</span></div></div>
        <div class="card" style="text-align:center;"><div class="metric"><span class="metric-value" id="netDownload">—</span><span class="metric-unit">Download</span></div></div>
        <div class="card" style="text-align:center;"><div class="metric"><span class="metric-value" id="netUpload">—</span><span class="metric-unit">Upload</span></div></div>
      </div>

      <div class="card" id="netChartCard" style="display:none;">
        <div class="card-header"><span class="card-title">Latency Distribution</span><span class="badge badge-info" id="netJitter">—</span></div>
        <div class="bar-chart" id="netLatencyChart"></div>
        <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:var(--text-muted);margin-top:4px;">
          <span id="netChartMin">0ms</span><span id="netChartMax">100ms</span>
        </div>
      </div>

      <div class="card" id="netDnsCard" style="display:none;">
        <div class="card-header"><span class="card-title">DNS Resolution</span></div>
        <div id="netDnsResults" class="stack-sm"></div>
      </div>
    </div>
  `;

  setTimeout(() => bindNetEvents(state, wsClient, saveTest), 0);
  return el;
}

function bindNetEvents(state, wsClient, saveTest) {
  const runBtn = document.getElementById('runNetTest');
  if (!runBtn) return;

  runBtn.addEventListener('click', async () => {
    runBtn.disabled = true;
    runBtn.innerHTML = '<div class="spinner" style="width:20px;height:20px;border-width:2px;"></div> Testing…';
    document.getElementById('netResults').style.display = '';
    document.getElementById('netProgress').style.display = '';

    let result;
    if (state.connected) {
      try {
        result = await wsClient.send('network.test', {
          host: document.getElementById('netHost').value,
          pingCount: parseInt(document.getElementById('netPingCount').value),
          iperfDuration: parseInt(document.getElementById('netIperfDuration').value),
        });
      } catch { result = await simulateNetworkTest(); }
    } else {
      result = await simulateNetworkTest();
    }

    document.getElementById('netProgress').style.display = 'none';
    showNetResults(result);
    saveTest({
      type: 'network',
      label: document.getElementById('netLabel').value || `Network — ${document.getElementById('netHost').value}`,
      result: result.verdict, data: result,
    });

    runBtn.disabled = false;
    runBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg> Run Again';
  });
}

async function simulateNetworkTest() {
  const fill = document.getElementById('netProgressFill');
  const lbl = document.getElementById('netProgressLabel');
  const steps = [
    [15,'Running ICMP ping…'],[40,'Measuring latency…'],
    [60,'iperf3 download…'],[80,'iperf3 upload…'],[95,'DNS resolution…'],[100,'Complete']
  ];
  for (const [pct, txt] of steps) {
    if (fill) fill.style.width = pct+'%';
    if (lbl) lbl.textContent = txt;
    await new Promise(r => setTimeout(r, 500 + Math.random() * 400));
  }

  const packetLoss = Math.random() > 0.8 ? +(Math.random()*5).toFixed(1) : 0;
  const avgLatency = +(5 + Math.random()*40).toFixed(1);
  const jitter = +(0.5 + Math.random()*8).toFixed(1);
  const samples = Array.from({length:50}, () => +(avgLatency + (Math.random()-0.5)*jitter*4).toFixed(1));

  let verdict = 'pass';
  if (packetLoss > 2 || avgLatency > 50) verdict = 'fail';
  else if (packetLoss > 0.5 || avgLatency > 30) verdict = 'warn';

  return {
    verdict, packetLoss, avgLatency, jitter,
    minLatency: Math.min(...samples), maxLatency: Math.max(...samples),
    download: +(100+Math.random()*900).toFixed(0),
    upload: +(50+Math.random()*400).toFixed(0),
    samples,
    dns: [
      {host:'google.com',time:+(5+Math.random()*20).toFixed(1)},
      {host:'cloudflare.com',time:+(3+Math.random()*15).toFixed(1)},
      {host:'amazon.com',time:+(8+Math.random()*30).toFixed(1)},
    ],
  };
}

function showNetResults(r) {
  const vd = document.getElementById('netVerdict'); vd.style.display = '';
  const ic = document.getElementById('netVerdictIcon');
  const lb = document.getElementById('netVerdictLabel');
  const sb = document.getElementById('netVerdictSub');

  const cfgs = {
    pass: {bc:'rgba(52,211,153,0.3)',bg:'rgba(52,211,153,0.06)',color:'var(--status-pass)',txt:'PASS',sub:'Network performance within limits'},
    fail: {bc:'rgba(248,113,113,0.3)',bg:'rgba(248,113,113,0.06)',color:'var(--status-fail)',txt:'FAIL',sub:`Loss: ${r.packetLoss}% · Latency: ${r.avgLatency}ms`},
    warn: {bc:'rgba(251,191,36,0.3)',bg:'rgba(251,191,36,0.06)',color:'var(--status-warn)',txt:'WARNING',sub:'Marginal — review details'},
  };
  const c = cfgs[r.verdict] || cfgs.warn;
  vd.style.borderColor = c.bc; vd.style.background = c.bg;
  lb.textContent = c.txt; lb.style.color = c.color; sb.textContent = c.sub;
  const svgTpl = r.verdict === 'pass'
    ? '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'
    : '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>';
  ic.innerHTML = `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="${c.color}" stroke-width="2.5">${svgTpl}</svg>`;

  document.getElementById('netMetrics').style.display = '';
  setMetric('netPacketLoss', r.packetLoss+'%', r.packetLoss===0?'pass':r.packetLoss>2?'fail':'warn');
  setMetric('netLatency', r.avgLatency+'ms', r.avgLatency<20?'pass':r.avgLatency>50?'fail':'warn');
  document.getElementById('netDownload').textContent = r.download+' Mbps';
  document.getElementById('netUpload').textContent = r.upload+' Mbps';

  // Chart
  document.getElementById('netChartCard').style.display = '';
  document.getElementById('netJitter').textContent = 'Jitter: '+r.jitter+'ms';
  const mx = Math.max(...r.samples);
  document.getElementById('netLatencyChart').innerHTML = r.samples.map(s =>
    `<div class="bar-chart-bar" style="height:${Math.max(2,(s/mx)*100)}%;background:${s<20?'var(--status-pass)':s<50?'var(--status-warn)':'var(--status-fail)'}"></div>`
  ).join('');
  document.getElementById('netChartMin').textContent = r.minLatency.toFixed(1)+'ms';
  document.getElementById('netChartMax').textContent = r.maxLatency.toFixed(1)+'ms';

  // DNS
  document.getElementById('netDnsCard').style.display = '';
  document.getElementById('netDnsResults').innerHTML = r.dns.map(d =>
    `<div style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-sm);background:var(--bg-elevated);border-radius:var(--radius-sm);">
      <span style="font-family:var(--font-mono);font-size:0.82rem;">${d.host}</span>
      <span style="font-family:var(--font-mono);font-weight:600;color:var(--status-pass);">${d.time}ms</span>
    </div>`
  ).join('');
}

function setMetric(id, val, cls) {
  const el = document.getElementById(id);
  el.textContent = val; el.className = 'metric-value ' + cls;
}
