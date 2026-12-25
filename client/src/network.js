export class NetworkClient {
  constructor(onMessage) {
    this.onMessage = onMessage;
    this.ws = null;
    this.connected = false;
    this.pending = null;
  }

  connect() {
    if (this.ws?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.pending) return this.pending;
    // Các thao tác bấm nhanh dùng chung lần bắt tay WebSocket.
    this.pending = new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}`;
      this.ws = new WebSocket(url);

      this.ws.addEventListener('open', () => {
        this.connected = true;
        resolve();
      });
      this.ws.addEventListener('message', (event) => {
        try {
          this.onMessage(JSON.parse(event.data));
        } catch {
          // Bỏ qua gói lỗi
        }
      });
      this.ws.addEventListener('close', () => {
        this.connected = false;
        reject(new Error('WebSocket đã đóng'));
      });
      this.ws.addEventListener('error', (err) => {
        this.connected = false;
        reject(err);
      });
    }).finally(() => { this.pending = null; });
    return this.pending;
  }

  send(payload) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(payload));
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }
}
