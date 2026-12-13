// Entry point: Phaser initialization, Lobby HTML overlay bindings, QR LAN display & Fullscreen/PWA UX
import { net } from './net.js';
import { sound } from './audio.js';
import { renderQrCode } from './qrcode.js';
import { LobbyScene } from './lobbyScene.js';
import { BattleScene } from './battleScene.js';

const lobbyOverlay = document.getElementById('lobby-overlay');
const roomInput = document.getElementById('room-code-input');
const lobbyStatus = document.getElementById('lobby-status');
const btnJoinRoom = document.getElementById('btn-join-room');
const btnRandomRoom = document.getElementById('btn-random-room');
const btnBotMode = document.getElementById('btn-bot-mode');
const btnLeaveRoom = document.getElementById('btn-leave-room');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnLobbyFs = document.getElementById('btn-lobby-fs');
const btnIosGuide = document.getElementById('btn-ios-guide');
const iosModal = document.getElementById('ios-pwa-modal');
const btnCloseIos = document.getElementById('btn-close-ios-modal');
const portraitWarn = document.getElementById('portrait-warning');
const qrWrap = document.getElementById('qr-canvas-wrap');
const lanUrlText = document.getElementById('lan-url-text');

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches;

if (isIOS && !isStandalone) {
  btnIosGuide.style.display = 'inline-block';
}

function tryEnterFullscreen() {
  sound.unlock();
  if (isIOS) {
    if (!isStandalone) {
      iosModal.classList.add('open');
    }
    return;
  }
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
  if (req && !document.fullscreenElement) {
    Promise.resolve(req.call(el)).then(() => {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    }).catch(() => {});
  }
}

btnFullscreen.addEventListener('click', tryEnterFullscreen);
btnLobbyFs.addEventListener('click', tryEnterFullscreen);
btnIosGuide.addEventListener('click', () => iosModal.classList.add('open'));
btnCloseIos.addEventListener('click', () => iosModal.classList.remove('open'));

btnRandomRoom.addEventListener('click', () => {
  roomInput.value = String(Math.floor(1000 + Math.random() * 9000));
});

let phaserGame = null;

function bootPhaserIfNeeded() {
  if (phaserGame) return;
  if (typeof Phaser === 'undefined') {
    lobbyStatus.textContent = '正在加载游戏引擎，请稍候 2 秒再试...';
    return;
  }
  phaserGame = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-root',
    width: 1280,
    height: 720,
    pixelArt: true,
    backgroundColor: '#0b1120',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      activePointers: 4,
    },
    scene: [LobbyScene, BattleScene],
  });
}

async function enterGameRoom(botMode) {
  sound.unlock();
  bootPhaserIfNeeded();
  const code = roomInput.value.trim().toUpperCase();
  if (!botMode && !code) {
    lobbyStatus.textContent = '请先输入 4~8 位房间号！';
    return;
  }
  lobbyStatus.textContent = botMode ? '正在启动单人 AI 练习房...' : `正在连接房间 ${code}...`;

  try {
    await net.joinRoom(code, botMode);
  } catch {
    lobbyStatus.textContent = '连接失败，请确认服务器已开启并处于同一局域网';
  }
}

btnJoinRoom.addEventListener('click', () => {
  tryEnterFullscreenIfAndroid();
  enterGameRoom(false);
});

btnBotMode.addEventListener('click', () => {
  tryEnterFullscreenIfAndroid();
  enterGameRoom(true);
});

function tryEnterFullscreenIfAndroid() {
  if (!isIOS && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
    tryEnterFullscreen();
  }
}

btnLeaveRoom.addEventListener('click', () => {
  net.leaveRoom();
  lobbyOverlay.classList.remove('hidden');
  btnLeaveRoom.style.display = 'none';
  portraitWarn.classList.remove('active-in-battle');
  lobbyStatus.textContent = '已返回大厅，可输入新房间号开战';
  if (phaserGame) {
    phaserGame.scene.stop('BattleScene');
    phaserGame.scene.start('LobbyScene');
  }
});

net.on('joined', (msg) => {
  lobbyOverlay.classList.add('hidden');
  btnLeaveRoom.style.display = 'inline-block';
  portraitWarn.classList.add('active-in-battle');
  if (phaserGame && phaserGame.scene.isActive('BattleScene')) {
    phaserGame.scene.stop('BattleScene');
    phaserGame.scene.start('LobbyScene');
  }
});

net.on('error', (err) => {
  lobbyOverlay.classList.remove('hidden');
  lobbyStatus.textContent = err.message || '房间加入失败';
});

net.on('disconnected', () => {
  if (lobbyOverlay.classList.contains('hidden')) {
    lobbyOverlay.classList.remove('hidden');
    btnLeaveRoom.style.display = 'none';
    portraitWarn.classList.remove('active-in-battle');
    lobbyStatus.textContent = '与服务器断开连接，请重新进入房间';
  }
});

// Fetch public origin or LAN URL & draw scannable QR code
async function initLanQr() {
  const isLocalHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!isLocalHost) {
    const publicUrl = window.location.origin;
    lanUrlText.textContent = publicUrl;
    renderQrCode(qrWrap, publicUrl);
    return;
  }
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

initLanQr();
