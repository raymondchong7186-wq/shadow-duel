// Entry point: Modern Neon Arcade Lobby, Live Multi-Room Browser, QR Invite Modal & Fullscreen/PWA UX
import { net } from './net.js';
import { sound } from './audio.js';
import { renderQrCode } from './qrcode.js';
import { LobbyScene } from './lobbyScene.js';
import { BattleScene } from './battleScene.js';

const lobbyOverlay = document.getElementById('lobby-overlay');
const nickInput = document.getElementById('nick-input');
const onlineSummary = document.getElementById('online-summary');
const createNameInput = document.getElementById('create-name-input');
const createCodeInput = document.getElementById('create-code-input');
const joinCodeInput = document.getElementById('join-code-input');
const roomsListEl = document.getElementById('rooms-list');
const lobbyStatus = document.getElementById('lobby-status');

const btnBotMode = document.getElementById('btn-bot-mode');
const btnCreateRoom = document.getElementById('btn-create-room');
const btnRandomCode = document.getElementById('btn-random-code');
const btnJoinCode = document.getElementById('btn-join-code');
const btnRefreshRooms = document.getElementById('btn-refresh-rooms');
const btnLeaveRoom = document.getElementById('btn-leave-room');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnLobbyFs = document.getElementById('btn-lobby-fs');
const btnOpenQr = document.getElementById('btn-open-qr');
const btnCloseQr = document.getElementById('btn-close-qr');
const qrModal = document.getElementById('qr-modal');
const qrWrap = document.getElementById('qr-canvas-wrap');
const lanUrlText = document.getElementById('lan-url-text');
const portraitWarn = document.getElementById('portrait-warning');

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches;

const rand4 = () => String(Math.floor(1000 + Math.random() * 9000));
createCodeInput.value = rand4();

const savedNick = localStorage.getItem('sf_nick');
if (savedNick) nickInput.value = savedNick;
else nickInput.value = `武者${rand4().slice(-2)}`;

function getNick() {
  const n = nickInput.value.trim().slice(0, 10) || '格斗家';
  localStorage.setItem('sf_nick', n);
  return n;
}

nickInput.addEventListener('change', () => {
  net.setNick(getNick()).catch(() => {});
});

function tryEnterFullscreen() {
  sound.unlock();
  if (document.fullscreenElement || document.webkitFullscreenElement || isStandalone) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
  const fallback = () => {
    if (isIOS) qrModal.classList.add('open');
  };
  if (!req || (document.fullscreenEnabled ?? document.webkitFullscreenEnabled) === false) {
    fallback();
    return;
  }
  try {
    Promise.resolve(req.call(el)).then(() => {
      screen.orientation?.lock?.('landscape').catch(() => {});
    }).catch(fallback);
  } catch { fallback(); }
}

function tryEnterFullscreenIfAndroid() {
  if (!isIOS && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
    tryEnterFullscreen();
  }
}

btnFullscreen.addEventListener('click', tryEnterFullscreen);
btnLobbyFs.addEventListener('click', tryEnterFullscreen);
btnOpenQr.addEventListener('click', () => qrModal.classList.add('open'));
btnCloseQr.addEventListener('click', () => qrModal.classList.remove('open'));
btnRandomCode.addEventListener('click', () => { createCodeInput.value = rand4(); });

let phaserGame = null;
function bootPhaserIfNeeded() {
  if (phaserGame) return;
  if (typeof Phaser === 'undefined') {
    lobbyStatus.textContent = '正在加载街机引擎，请稍等 2 秒再点...';
    return;
  }
  phaserGame = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-root',
    width: 1280,
    height: 720,
    pixelArt: true,
    backgroundColor: '#070a14',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 4 },
    scene: [LobbyScene, BattleScene],
  });
}

function enterSceneClean() {
  document.activeElement?.blur();
  lobbyStatus.textContent = '';
  lobbyOverlay.classList.add('hidden');
  btnLeaveRoom.style.display = 'inline-block';
  portraitWarn.classList.add('active-in-battle');
  if (phaserGame && phaserGame.isBooted) {
    if (phaserGame.scene.isActive('BattleScene')) phaserGame.scene.stop('BattleScene');
    if (!phaserGame.scene.isActive('LobbyScene')) phaserGame.scene.start('LobbyScene');
  }
}

// 1. Solo AI Practice (0ms local)
btnBotMode.addEventListener('click', () => {
  sound.unlock();
  tryEnterFullscreenIfAndroid();
  window.sfSession = null;
  net.botMode = true;
  net.mySlot = 1;
  net.p1Name = getNick();
  net.p2Name = 'AI 陪练';
  bootPhaserIfNeeded();
  enterSceneClean();
});

// 2. Create Public Room (appears immediately in Lobby Room List!)
btnCreateRoom.addEventListener('click', async () => {
  sound.unlock();
  tryEnterFullscreenIfAndroid();
  const code = (createCodeInput.value.trim() || rand4()).toUpperCase();
  const name = createNameInput.value.trim() || `${getNick()}的武馆`;
  createCodeInput.value = code;
  lobbyStatus.textContent = `正在创建房间 #${code}...`;
  window.sfSession = null;
  bootPhaserIfNeeded();
  try {
    await net.joinRoom(code, name, getNick());
  } catch {
    lobbyStatus.textContent = '连接服务器失败，请检查网络';
  }
});

// 3. Join by secret room code
btnJoinCode.addEventListener('click', async () => {
  sound.unlock();
  tryEnterFullscreenIfAndroid();
  const code = joinCodeInput.value.trim().toUpperCase();
  if (!code) {
    lobbyStatus.textContent = '请输入你要加入的房间号！';
    return;
  }
  lobbyStatus.textContent = `正在加入房间 #${code}...`;
  window.sfSession = null;
  bootPhaserIfNeeded();
  try {
    await net.joinRoom(code, '', getNick());
  } catch {
    lobbyStatus.textContent = '连接服务器失败，请检查网络';
  }
});

for (const [field, button] of [[joinCodeInput, btnJoinCode], [createCodeInput, btnCreateRoom], [createNameInput, btnCreateRoom]]) {
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && !event.repeat) button.click();
  });
}

btnRefreshRooms.addEventListener('click', () => {
  btnRefreshRooms.textContent = '刷新中';
  setTimeout(() => { btnRefreshRooms.textContent = '↻ 刷新'; }, 550);
  net.refreshRooms().catch(() => {});
});

btnLeaveRoom.addEventListener('click', () => {
  net.leaveRoom();
  window.sfSession = null;
  lobbyOverlay.classList.remove('hidden');
  btnLeaveRoom.style.display = 'none';
  portraitWarn.classList.remove('active-in-battle');
  lobbyStatus.textContent = '已返回大厅，可随时点击房间加入或创建新房间';
  if (phaserGame) {
    phaserGame.scene.stop('BattleScene');
    phaserGame.scene.stop('LobbyScene');
  }
  net.refreshRooms().catch(() => {});
});

net.on('joined', () => {
  enterSceneClean();
});

net.on('error', (err) => {
  lobbyOverlay.classList.remove('hidden');
  lobbyStatus.textContent = err.message || '加入房间失败';
});

net.on('disconnected', () => {
  onlineSummary.textContent = '连接断开 · 重连中...';
  if (lobbyOverlay.classList.contains('hidden')) {
    lobbyOverlay.classList.remove('hidden');
    btnLeaveRoom.style.display = 'none';
    portraitWarn.classList.remove('active-in-battle');
    lobbyStatus.textContent = '与服务器断开连接，请重新进入房间';
  }
});

// Live Multi-Room Browser Rendering
net.on('room_list', (data) => {
  const rooms = data.rooms || [];
  onlineSummary.textContent = `在线 ${data.onlineCount || 1} 人 · ${rooms.length} 个房间`;

  if (!rooms.length) {
    roomsListEl.innerHTML = `
      <div class="empty-rooms">
        <div class="duel" aria-hidden="true"><i class="fighter"></i><b>VS</b><i class="fighter"></i></div>
        <strong>还没有人开房</strong>
        创建公开房间，等好友来挑战
      </div>`;
    return;
  }

  roomsListEl.innerHTML = '';
  for (const r of rooms) {
    const item = document.createElement('div');
    item.className = `room-item ${r.status === 'waiting' ? 'waiting' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'room-meta';

    const title = document.createElement('div');
    title.className = 'room-name';
    title.textContent = `#${r.code} · ${r.name}`;

    const players = document.createElement('div');
    players.className = 'room-players';
    players.textContent = r.status === 'waiting'
      ? `🟢 1/2 等待挑战 · 房主「${r.p1Name}」正在等你`
      : `🟠 2/2 激战中 · ${r.p1Name} vs ${r.p2Name}`;

    meta.appendChild(title);
    meta.appendChild(players);
    item.appendChild(meta);

    if (r.status === 'waiting') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-emerald';
      btn.textContent = '点击挑战 →';
      btn.addEventListener('click', async () => {
        sound.unlock();
        tryEnterFullscreenIfAndroid();
        window.sfSession = null;
        bootPhaserIfNeeded();
        lobbyStatus.textContent = `正在进入房间 #${r.code}...`;
        await net.joinRoom(r.code, r.name, getNick());
      });
      item.appendChild(btn);
    } else {
      const tag = document.createElement('span');
      tag.style.cssText = 'font-size:12px; color:#fb923c; font-weight:700;';
      tag.textContent = '对战中';
      item.appendChild(tag);
    }

    roomsListEl.appendChild(item);
  }
});

async function initLobbyConnectionAndQr() {
  const isLocalHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!isLocalHost) {
    const url = window.location.origin;
    lanUrlText.textContent = url;
    renderQrCode(qrWrap, url);
  } else {
    try {
      const res = await fetch('/api/server-info');
      const info = await res.json();
      const url = (info.lanUrls && info.lanUrls[0]) || window.location.origin;
      lanUrlText.textContent = url;
      renderQrCode(qrWrap, url);
    } catch {
      lanUrlText.textContent = window.location.origin;
      renderQrCode(qrWrap, window.location.origin);
    }
  }

  // Immediately connect WebSocket on lobby load so live room list updates automatically!
  try {
    await net.setNick(getNick());
    await net.refreshRooms();
  } catch {
    onlineSummary.textContent = '正在唤醒服务器...';
  }
}

initLobbyConnectionAndQr();
