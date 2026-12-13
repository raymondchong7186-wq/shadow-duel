// Lightweight QR rendering helper using local qrcode-generator (with clean fallback)
export function renderQrCode(container, text) {
  container.innerHTML = '';
  if (typeof window.qrcode === 'function') {
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const count = qr.getModuleCount();
      const scale = Math.max(3, Math.floor(136 / count));
      const size = count * scale;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#0f172a';
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(c * scale, r * scale, scale, scale);
          }
        }
      }
      container.appendChild(canvas);
      return;
    } catch (_) {
      // Fallback below
    }
  }
  const box = document.createElement('div');
  box.style.cssText = 'width:136px;height:136px;display:flex;align-items:center;justify-content:center;color:#0f172a;font-size:12px;font-weight:700;padding:8px;';
  box.textContent = '请复制下方链接到手机浏览器打开';
  container.appendChild(box);
}
