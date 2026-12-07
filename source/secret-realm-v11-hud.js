/**
 * secret-realm-v11-hud.js
 *
 * V11 Compass + Remote Tide [Q] Badge + Causal Chain + Unified [E]/Handpan Echo Meter HUD.
 */

import {
  V11_LANDMARKS,
  WATER_LEVEL,
  computeCompassHeadingDeg,
  computeTargetCompassMarker,
} from './secret-realm-v11-blueprint.js';

const WATER_LABELS = {
  [WATER_LEVEL.LOW]: '低水位（露湖底/底层棱镜）',
  [WATER_LEVEL.MID]: '中水位（镜面湖/回声生效）',
  [WATER_LEVEL.HIGH]: '高水位（浮舟电梯二层光廊）',
};

const CARDINAL_TICKS = [
  { deg: 0, label: '北', major: true, color: '#34d399' },
  { deg: 45, label: '东北', major: false, color: '#94a3b8' },
  { deg: 90, label: '东', major: true, color: '#fbbf24' },
  { deg: 135, label: '东南', major: false, color: '#94a3b8' },
  { deg: 180, label: '南', major: true, color: '#cbd5e1' },
  { deg: 225, label: '西南', major: false, color: '#94a3b8' },
  { deg: 270, label: '西', major: true, color: '#fef08a' },
  { deg: 315, label: '西北', major: false, color: '#94a3b8' },
];

export function createSecretRealmV11Hud(mountParent = null) {
  if (typeof document === 'undefined') {
    return { show() {}, hide() {}, update() {}, dispose() {} };
  }

  const root = document.createElement('div');
  root.id = 'secret-realm-v11-hud';
  root.style.cssText = [
    'position:fixed', 'top:12px', 'left:50%', 'transform:translateX(-50%)',
    'z-index:48', 'pointer-events:none', 'display:none', 'flex-direction:column',
    'align-items:center', 'gap:6px', 'width:min(580px, 94vw)',
    'font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
  ].join(';');

  const compassWrap = document.createElement('div');
  compassWrap.style.cssText = [
    'position:relative', 'width:100%', 'height:34px',
    'background:linear-gradient(90deg, rgba(6,18,26,0.15) 0%, rgba(8,24,34,0.88) 16%, rgba(8,24,34,0.88) 84%, rgba(6,18,26,0.15) 100%)',
    'border-top:1px solid rgba(126,242,255,0.35)', 'border-bottom:1px solid rgba(126,242,255,0.35)',
    'border-radius:10px', 'overflow:hidden', 'backdrop-filter:blur(8px)',
  ].join(';');

  const pin = document.createElement('div');
  pin.style.cssText = 'position:absolute;top:0;left:50%;transform:translateX(-50%);width:2px;height:8px;background:#fde047;z-index:3;';
  const tape = document.createElement('div');
  tape.style.cssText = 'position:absolute;inset:0;';
  compassWrap.append(pin, tape);

  const chainBar = document.createElement('div');
  chainBar.style.cssText = [
    'background:rgba(8,22,30,0.86)', 'border:1px solid rgba(110,230,248,0.35)',
    'border-radius:10px', 'padding:5px 12px', 'color:#e2f6fb', 'font-size:12px',
    'display:flex', 'flex-wrap:wrap', 'justify-content:center', 'align-items:center', 'gap:8px',
  ].join(';');

  const objBar = document.createElement('div');
  objBar.style.cssText = [
    'background:rgba(12,34,46,0.9)', 'border:1px solid rgba(253,224,71,0.48)',
    'border-radius:10px', 'padding:5px 14px', 'color:#fef08a', 'font-size:12.5px', 'text-align:center',
  ].join(';');

  root.append(compassWrap, chainBar, objBar);
  (mountParent || document.body).appendChild(root);

  return {
    show() { root.style.display = 'flex'; },
    hide() { root.style.display = 'none'; },
    update({ camPos, camForward, engine }) {
      if (!camPos || !camForward || !engine) return;
      const heading = computeCompassHeadingDeg(camForward.x, camForward.z);
      const activeObj = engine.getActiveObjective();
      const halfSpan = 75;

      let html = '';
      for (const t of CARDINAL_TICKS) {
        const d = ((t.deg - heading + 540) % 360) - 180;
        if (Math.abs(d) > halfSpan) continue;
        const pct = 50 + (d / halfSpan) * 48;
        html += `<span style="position:absolute;left:${pct.toFixed(1)}%;top:5px;transform:translateX(-50%);color:${t.color};font-size:${t.major ? '13px' : '10.5px'};font-weight:${t.major ? '700' : '400'};white-space:nowrap">${t.label}</span>`;
      }

      const keys = ['eastSluice', 'westRaft', 'northEcho', 'centerTower'];
      if (!keys.includes(activeObj.targetId) && V11_LANDMARKS[activeObj.targetId]) {
        keys.push(activeObj.targetId);
      }
      for (const k of keys) {
        const lm = V11_LANDMARKS[k];
        const m = computeTargetCompassMarker(camPos, camForward, lm);
        const clamped = Math.max(-halfSpan + 4, Math.min(halfSpan - 4, m.deltaDeg));
        const pct = 50 + (clamped / halfSpan) * 48;
        const isAct = activeObj.targetId === k;
        html += `<span style="position:absolute;left:${pct.toFixed(1)}%;bottom:2px;transform:translateX(-50%);background:${isAct ? 'rgba(253,224,71,0.25)' : 'rgba(15,23,42,0.68)'};border:${isAct ? '1px solid #fde047' : '1px solid rgba(148,163,184,0.35)'};border-radius:999px;padding:0 5px;color:${lm.color};font-size:10px;white-space:nowrap">${isAct ? '★' : ''}${lm.short} ${m.distance}m</span>`;
      }
      tape.innerHTML = html;

      const s = engine.seals;
      const chip = (ok, txt, col) => `<span style="color:${ok ? '#6ee7b7' : col};font-weight:${ok ? '700' : '500'}">${ok ? '✓' : '○'} ${txt}</span>`;
      const qBadge = engine.remoteTideUnlocked
        ? `<span style="background:rgba(56,189,248,0.22);border:1px solid #38bdf8;border-radius:999px;padding:1px 7px;color:#7ef2ff;font-weight:700">[Q] 随身控水：${WATER_LABELS[engine.waterLevel]}</span>`
        : `<span style="color:#fde68a">${WATER_LABELS[engine.waterLevel]}</span>`;

      chainBar.innerHTML = [
        chip(s.east, '① 东·潮汐', '#fbbf24'),
        `<span style="color:#64748b">▶</span>`,
        chip(s.west, '② 西·浮舟光镜', '#fef08a'),
        `<span style="color:#64748b">▶</span>`,
        chip(s.north, '③ 北·镜湖回声', '#34d399'),
        qBadge,
      ].join('');

      objBar.textContent = activeObj.text;
    },
    dispose() { root.remove(); },
  };
}
