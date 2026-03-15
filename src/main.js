/* ===================================================================
   CableScope — Main Entry Point
   App router | Module loader | Connection state
   =================================================================== */

import './style.css';
import { wsClient } from './lib/ws-client.js';
import { renderDashboard } from './modules/dashboard.js';
import { renderCableTest } from './modules/cable-test.js';
import { renderNetworkTest } from './modules/network-test.js';
import { renderFiberTest } from './modules/fiber-test.js';
import { renderPoeTest } from './modules/poe-test.js';
import { renderReports } from './modules/reports.js';
import { renderDeviceManager } from './modules/device-manager.js';

// ---- State ----
const state = {
  currentView: 'dashboard',
  connected: false,
  deviceInfo: null,
  testHistory: [],
};

// ---- View Registry ----
const views = {
  'dashboard':    renderDashboard,
  'cable-test':   renderCableTest,
  'network-test': renderNetworkTest,
  'fiber-test':   renderFiberTest,
  'poe-test':     renderPoeTest,
  'reports':      renderReports,
  'device-manager': renderDeviceManager,
};

// ---- Router ----
function navigate(viewName) {
  if (!views[viewName]) return;
  state.currentView = viewName;
  const main = document.getElementById('mainContent');
  main.innerHTML = '';
  main.scrollTop = 0;

  // Render view
  const el = views[viewName](state, { navigate, wsClient, saveTest, getTests });
  if (typeof el === 'string') {
    main.innerHTML = el;
  } else if (el instanceof HTMLElement) {
    main.appendChild(el);
  }

  // Bind any post-render handlers
  bindPostRender(viewName);

  // Update nav
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
}

function bindPostRender(viewName) {
  // Quick-launch buttons on dashboard
  document.querySelectorAll('[data-navigate]').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.navigate));
  });
}

// ---- Test History (IndexedDB backed, fallback to localStorage) ----
function saveTest(test) {
  test.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  test.timestamp = new Date().toISOString();
  const history = getTests();
  history.unshift(test);
  // Keep last 200
  if (history.length > 200) history.length = 200;
  localStorage.setItem('cablescope_tests', JSON.stringify(history));
  state.testHistory = history;
  return test;
}

function getTests() {
  try {
    return JSON.parse(localStorage.getItem('cablescope_tests') || '[]');
  } catch { return []; }
}

// ---- Connection Badge ----
const badge = document.getElementById('connectionBadge');
badge.addEventListener('click', () => navigate('device-manager'));

wsClient.on('status', (status) => {
  badge.className = 'connection-badge';
  const dot = badge.querySelector('.connection-dot');
  const label = badge.querySelector('.connection-label');

  if (status === 'connected') {
    badge.classList.add('connected');
    label.textContent = 'Connected';
    state.connected = true;
  } else if (status === 'connecting') {
    badge.classList.add('connecting');
    label.textContent = 'Connecting…';
  } else {
    label.textContent = 'Disconnected';
    state.connected = false;
  }
});

wsClient.on('device-info', (info) => {
  state.deviceInfo = info;
});

// ---- Bottom Nav ----
document.getElementById('bottomNav').addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-btn');
  if (btn && btn.dataset.view) navigate(btn.dataset.view);
});

// ---- Init ----
state.testHistory = getTests();
navigate('dashboard');

// Try auto-connect to last known Pi
const lastPi = localStorage.getItem('cablescope_pi_url');
if (lastPi) {
  wsClient.connect(lastPi);
}
