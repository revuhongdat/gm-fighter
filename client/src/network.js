export class NetworkClient {
  // onClose: kết nối đang mở bị đứt, không phải do disconnect().
  constructor(onMessage, onClose = () => {}) {
    this.onMessage = onMessage;
    this.onClose = onClose;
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
      const ws = new WebSocket(url);
      this.ws = ws;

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
        // Ổ cắm cũ có thể báo đóng rất muộn, khi đã có kết nối mới.
        const current = this.ws === ws;
        const dropped = this.connected && current;
        if (current) this.connected = false;
        reject(new Error('WebSocket đã đóng'));
        if (dropped) this.onClose();
      });
      // Trình duyệt luôn báo close ngay sau error, nên việc rớt mạng để close lo.
      this.ws.addEventListener('error', reject);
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
