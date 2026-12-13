// Multi-Room Lobby WebSocket + WebRTC Direct P2P (with transparent WebSocket Relay fallback)
export class NetClient {
  constructor() {
    this.ws = null;
    this.pc = null;
    this.dc = null;
    this.rtcReady = false;
    this.mySlot = 0;
    this.roomCode = '';
    this.roomName = '';
    this.p1Name = '';
    this.p2Name = '';
    this.botMode = false;
    this.pingMs = 0;
    this.listeners = new Map();
    this._pingTimer = null;
    this._p2pPingTimer = null;
  }

  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, []);
    this.listeners.get(ev).push(fn);
  }

  offAll(ev) {
    this.listeners.delete(ev);
  }

  emit(ev, payload) {
    const arr = this.listeners.get(ev);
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
        if (this._pingTimer) clearInterval(this._pingTimer);
        this._pingTimer = setInterval(() => {
          this.sendWs({ type: 'ping' });
        }, 20000);
        resolve();
      };

      ws.onerror = (err) => {
        this.emit('error', { message: '连接服务器失败，请刷新重试' });
        reject(err);
      };

      ws.onclose = () => {
        if (this._pingTimer) {
          clearInterval(this._pingTimer);
          this._pingTimer = null;
        }
        this._closeRtc();
        this.emit('disconnected', {});
      };

      ws.onmessage = (evt) => {
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }
        this._handleWsMsg(msg);
      };
    });
  }

  _handleWsMsg(msg) {
    const t = msg.type;
    if (t === 'room_list') {
      this.emit('room_list', msg);
    } else if (t === 'joined') {
      this.mySlot = msg.slot;
      this.roomCode = msg.roomCode;
      this.roomName = msg.roomName || '';
      this.p1Name = msg.p1Name || '';
      this.p2Name = msg.p2Name || '';
      this.emit('joined', msg);
      if (msg.ready && this.mySlot === 1) {
        this._startRtcAsHost();
      }
    } else if (t === 'room_ready') {
      this.p1Name = msg.p1Name || '';
      this.p2Name = msg.p2Name || '';
      this.emit('room_ready', msg);
      if (this.mySlot === 1) {
        this._startRtcAsHost();
      }
    } else if (t === 'peer_left') {
      this._closeRtc();
      this.mySlot = msg.slot || 1;
      this.p1Name = msg.p1Name || '';
      this.p2Name = '';
      this.emit('peer_left', msg);
    } else if (t === 'rtc_signal') {
      this._handleRtcSignal(msg.payload);
    } else if (t === 'relay') {
      this._handleGamePayload(msg.payload);
    } else if (t === 'error') {
      this.emit('error', msg);
    }
  }

  sendWs(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  async setNick(nick) {
    await this.connect();
    this.sendWs({ type: 'set_nick', nick });
  }

  async refreshRooms() {
    await this.connect();
    this.sendWs({ type: 'list_rooms' });
  }

  async joinRoom(roomCode, roomName, nick) {
    this.botMode = false;
    this._closeRtc();
    await this.connect();
    this.sendWs({ type: 'join_room', roomCode, roomName, nick });
  }

  leaveRoom() {
    this._closeRtc();
    if (!this.botMode) {
      this.sendWs({ type: 'leave_room' });
    }
    this.mySlot = 0;
    this.roomCode = '';
    this.botMode = false;
  }

  // Send game packet over WebRTC DataChannel when ready, otherwise seamlessly relay via WS
  sendGame(payload) {
    // Skip replaceable snapshots during congestion, never inputs or hit events.
    const transient = payload.t === 'state' && payload.frame && payload.s.phase === 'fighting' &&
      !payload.s.ev.length;
    if (this.dc && this.dc.readyState === 'open') {
      if (transient && this.dc.bufferedAmount > 8192) return;
      try {
        this.dc.send(JSON.stringify(payload));
        return;
      } catch {
        // fallback below
      }
    }
    if (transient && this.ws?.bufferedAmount > 8192) return;
    this.sendWs({ type: 'relay', payload });
  }

  _handleGamePayload(payload) {
    if (!payload) return;
    if (payload.t === 'ping_p2p') {
      this.sendGame({ t: 'pong_p2p', ts: payload.ts });
      return;
    }
    if (payload.t === 'pong_p2p') {
      this.pingMs = Math.max(1, Math.round(performance.now() - payload.ts));
      return;
    }
    this.emit('game_msg', payload);
  }

  _createPeerConnection() {
    this._closeRtc();
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
    });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendWs({ type: 'rtc_signal', payload: { kind: 'ice', candidate: e.candidate } });
      }
    };
    pc.ondatachannel = (e) => {
      this._wireDataChannel(e.channel);
    };
    this.pc = pc;
    return pc;
  }

  _wireDataChannel(dc) {
    this.dc = dc;
    dc.onopen = () => {
      this.rtcReady = true;
      if (this._p2pPingTimer) clearInterval(this._p2pPingTimer);
      this._p2pPingTimer = setInterval(() => {
        if (this.dc && this.dc.readyState === 'open') {
          this.sendGame({ t: 'ping_p2p', ts: performance.now() });
        }
      }, 2000);
      this.emit('transport_change', { p2p: true });
    };
    dc.onclose = () => {
      this.rtcReady = false;
      this.emit('transport_change', { p2p: false });
    };
    dc.onmessage = (evt) => {
      try {
        this._handleGamePayload(JSON.parse(evt.data));
      } catch {
        // ignore malformed
      }
    };
  }

  async _startRtcAsHost() {
    try {
      const pc = this._createPeerConnection();
      if (!pc) return;
      const dc = pc.createDataChannel('sf2', { ordered: true });
      this._wireDataChannel(dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendWs({ type: 'rtc_signal', payload: { kind: 'offer', sdp: pc.localDescription } });
    } catch {
      // WS relay remains active seamlessly
    }
  }

  async _handleRtcSignal(sig) {
    if (!sig) return;
    try {
      if (sig.kind === 'offer') {
        const pc = this._createPeerConnection();
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendWs({ type: 'rtc_signal', payload: { kind: 'answer', sdp: pc.localDescription } });
      } else if (sig.kind === 'answer' && this.pc) {
        await this.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
      } else if (sig.kind === 'ice' && this.pc) {
        await this.pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
      }
    } catch {
      // Fallback to WS relay without interrupting gameplay
    }
  }

  _closeRtc() {
    this.rtcReady = false;
    this.pingMs = 0;
    if (this._p2pPingTimer) {
      clearInterval(this._p2pPingTimer);
      this._p2pPingTimer = null;
    }
    if (this.dc) {
      try { this.dc.close(); } catch {}
      this.dc = null;
    }
    if (this.pc) {
      try { this.pc.close(); } catch {}
      this.pc = null;
    }
  }
}

export const net = new NetClient();
