/* ===================================================================
   CableScope — Reports Module
   Test History | Filter | Export
   =================================================================== */

export function renderReports(state, { navigate, getTests }) {
  const el = document.createElement('div');
  el.className = 'stack fade-in';
  const tests = getTests();

  el.innerHTML = `
    <div class="section-header">
      <div class="section-icon" style="background: var(--status-info-bg);">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--status-info)" stroke-width="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
      </div>
      <div>
        <span class="section-title">Test Reports</span>
        <div style="font-size:0.78rem; color:var(--text-secondary);">${tests.length} tests recorded</div>
      </div>
    </div>

    <div class="card" style="padding:var(--space-sm) var(--space-md);">
      <div style="display:flex;gap:var(--space-sm);overflow-x:auto;">
        <button class="btn btn-sm filter-btn active" data-filter="all">All</button>
        <button class="btn btn-sm btn-secondary filter-btn" data-filter="cable">Cable</button>
        <button class="btn btn-sm btn-secondary filter-btn" data-filter="network">Network</button>
        <button class="btn btn-sm btn-secondary filter-btn" data-filter="fiber">Fiber</button>
        <button class="btn btn-sm btn-secondary filter-btn" data-filter="poe">PoE</button>
      </div>
    </div>

    <div id="reportsList" class="stack-sm">
      ${tests.length === 0
        ? `<div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            <p>No test reports yet. Run a test to generate your first report.</p>
          </div>`
        : tests.map(t => reportRow(t)).join('')}
    </div>

    ${tests.length > 0 ? `
    <div class="grid-2">
      <button class="btn btn-secondary btn-block" id="exportCsv">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        Export CSV
      </button>
      <button class="btn btn-danger btn-block" id="clearHistory">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
        </svg>
        Clear All
      </button>
    </div>` : ''}
  `;

  setTimeout(() => {
    // Filter buttons
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => {
          b.classList.remove('active');
          b.classList.add('btn-secondary');
        });
        btn.classList.add('active');
        btn.classList.remove('btn-secondary');

        const filter = btn.dataset.filter;
        const filtered = filter === 'all' ? tests : tests.filter(t => t.type === filter);
        const list = document.getElementById('reportsList');
        list.innerHTML = filtered.length === 0
          ? '<div class="empty-state"><p>No tests matching this filter.</p></div>'
          : filtered.map(t => reportRow(t)).join('');
      });
    });

    // Export CSV
    const csvBtn = document.getElementById('exportCsv');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        const header = 'ID,Type,Label,Result,Timestamp\n';
        const rows = tests.map(t => `${t.id},${t.type},"${t.label}",${t.result},${t.timestamp}`).join('\n');
        const blob = new Blob([header + rows], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `cablescope_report_${Date.now()}.csv`;
        a.click(); URL.revokeObjectURL(url);
      });
    }

    // Clear history
    const clearBtn = document.getElementById('clearHistory');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (confirm('Clear all test history? This cannot be undone.')) {
          localStorage.removeItem('cablescope_tests');
          state.testHistory = [];
          navigate('reports');
        }
      });
    }
  }, 0);

  return el;
}

function reportRow(t) {
  const icons = {
    cable: '🔌', network: '🌐', fiber: '🔴', poe: '⚡',
  };
  const colors = {
    pass: 'var(--status-pass-bg)', fail: 'var(--status-fail-bg)',
    warn: 'var(--status-warn-bg)',
  };
  const d = new Date(t.timestamp);
  const time = d.toLocaleString('en-US', { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });

  return `
    <div class="card" style="padding:var(--space-sm) var(--space-md);">
      <div class="test-row" style="border:none;padding:0;">
        <div class="test-row-icon" style="background:${colors[t.result] || 'var(--status-info-bg)'}; font-size:1.2rem; display:flex;align-items:center;justify-content:center;">
          ${icons[t.type] || '📋'}
        </div>
        <div class="test-row-info">
          <div class="test-row-title">${t.label || t.type}</div>
          <div class="test-row-sub">${time} · ${t.type.toUpperCase()}</div>
        </div>
        <span class="badge badge-${t.result}">${t.result}</span>
      </div>
    </div>
  `;
}
