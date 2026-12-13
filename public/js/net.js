// WebSocket connection manager for room matchmaking & 60Hz combat state sync
export class NetClient {
  constructor() {
    this.ws = null;
    this.mySlot = 0;
    this.roomCode = '';
    this.botMode = false;
    this.latestState = null;
    this.listeners = new Map();
    this.connected = false;
    this._pingTimer = null;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
  }

  offAll(event) {
    this.listeners.delete(event);
  }

  emit(event, payload) {
    const arr = this.listeners.get(event);
    if (!arr) return;
    for (const fn of arr) fn(payload);
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}/ws`);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        if (this._pingTimer) clearInterval(this._pingTimer);
        this._pingTimer = setInterval(() => {
          this.send({ type: 'ping' });
        }, 20000);
        resolve();
      };

      ws.onerror = (err) => {
        this.connected = false;
        this.emit('error', { message: '网络连接失败，请检查服务器是否启动' });
        reject(err);
      };

      ws.onclose = () => {
        this.connected = false;
        if (this._pingTimer) {
          clearInterval(this._pingTimer);
          this._pingTimer = null;
        }
        this.emit('disconnected', {});
      };

      ws.onmessage = (evt) => {
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (msg.type === 'joined') {
          this.mySlot = msg.slot;
          this.roomCode = msg.roomCode;
          this.botMode = Boolean(msg.botMode);
          this.emit('joined', msg);
        } else if (msg.type === 'state') {
          this.latestState = msg;
          this.emit('state', msg);
        } else if (msg.type === 'error') {
          this.emit('error', msg);
        }
      };
    });
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  async joinRoom(roomCode, botMode = false) {
    await this.connect();
    this.send({ type: 'join_room', roomCode, botMode });
  }

  selectChar(charId, lock = false) {
    this.send({ type: 'select_char', charId, lock });
  }

  sendInput(jx, jz, presses) {
    this.send({ type: 'input', jx, jz, presses });
  }

  requestRematch() {
    this.send({ type: 'rematch' });
  }

  leaveRoom() {
    this.send({ type: 'leave_room' });
    this.mySlot = 0;
    this.roomCode = '';
    this.latestState = null;
  }
}

export const net = new NetClient();
