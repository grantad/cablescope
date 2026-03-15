/* ===================================================================
   CableScope — WebSocket Client
   JSON-RPC style communication with Raspberry Pi bridge
   =================================================================== */

export class WSClient extends EventTarget {
  constructor() {
    super();
    this.ws = null;
    this.url = null;
    this.connected = false;
    this.reconnectTimer = null;
    this.pendingRequests = new Map();
    this.requestId = 0;
  }

  connect(url) {
    this.url = url;
    this._doConnect();
  }

  _doConnect() {
    if (this.ws && this.ws.readyState <= 1) return;
    this.emit('status', 'connecting');

    try {
      this.ws = new WebSocket(this.url);
    } catch (e) {
      this.emit('status', 'disconnected');
      this._scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      clearTimeout(this.reconnectTimer);
      this.emit('status', 'connected');
      // Request device capabilities
      this.send('device.info').then(info => this.emit('device-info', info)).catch(() => {});
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.id && this.pendingRequests.has(msg.id)) {
          const { resolve, reject } = this.pendingRequests.get(msg.id);
          this.pendingRequests.delete(msg.id);
          if (msg.error) reject(new Error(msg.error));
          else resolve(msg.result);
        } else if (msg.event) {
          // Server-pushed event (e.g., live test data)
          this.emit(msg.event, msg.data);
        }
      } catch (e) {
        console.warn('WS parse error:', e);
      }
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.emit('status', 'disconnected');
      // Reject all pending requests
      for (const [, { reject }] of this.pendingRequests) {
        reject(new Error('Connection lost'));
      }
      this.pendingRequests.clear();
      this._scheduleReconnect();
    };

    this.ws.onerror = () => {
      // onclose will fire after this
    };
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        reject(new Error('Not connected'));
        return;
      }
      const id = ++this.requestId;
      this.pendingRequests.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));

      // Timeout after 30s
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('Request timeout'));
        }
      }, 30000);
    });
  }

  disconnect() {
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    this.connected = false;
    this.emit('status', 'disconnected');
  }

  _scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this._doConnect(), 3000);
  }

  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  on(type, handler) {
    this.addEventListener(type, (e) => handler(e.detail));
  }
}

// Singleton
export const wsClient = new WSClient();
