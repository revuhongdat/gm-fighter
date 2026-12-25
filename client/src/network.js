export class NetworkClient {
  constructor(onMessage) {
    this.onMessage = onMessage;
    this.ws = null;
    this.connected = false;
  }

  connect() {
    if (this.ws && this.ws.readyState <= 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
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
      this.ws.addEventListener('close', () => { this.connected = false; });
      this.ws.addEventListener('error', (err) => {
        this.connected = false;
        reject(err);
      });
    });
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
