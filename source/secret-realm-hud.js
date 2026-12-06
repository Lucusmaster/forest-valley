/**
 * source/secret-realm-hud.js
 * Lightweight, non-intrusive HUD overlay for the Water Curtain Secret Realm ("沉星镜渊").
 * Provides:
 * 1. Top compact objective tracker (3 seals + current water tier)
 * 2. Contextual proximity [E] interaction prompt
 * 3. Unmistakable 8-second Underground Tidal Surge warning bar
 */

const WATER_LABELS = ["低水位（露出湖底）", "中水位（对齐光镜）", "高水位（浮舟登顶）"];

export function createSecretRealmHud(mountParent = null) {
  if (typeof document === "undefined") {
    return {
      show() {},
      hide() {},
      update() {},
      showToast() {},
      dispose() {},
    };
  }

  const root = document.createElement("div");
  root.id = "secret-realm-hud";
  root.style.cssText = [
    "position:fixed",
    "inset:0",
    "pointer-events:none",
    "z-index:40",
    "display:none",
    "font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif",
  ].join(";");

  // 1. Top objective bar
  const topBar = document.createElement("div");
  topBar.style.cssText = [
    "position:absolute",
    "top:16px",
    "left:50%",
    "transform:translateX(-50%)",
    "background:rgba(8,22,30,0.78)",
    "backdrop-filter:blur(10px)",
    "border:1px solid rgba(90,210,235,0.35)",
    "border-radius:14px",
    "padding:8px 16px",
    "color:#e6f7fb",
    "font-size:13px",
    "display:flex",
    "align-items:center",
    "gap:14px",
    "box-shadow:0 8px 24px rgba(0,0,0,0.35)",
    "white-space:nowrap",
  ].join(";");
  root.appendChild(topBar);

  // 2. Surge warning banner
  const surgeBar = document.createElement("div");
  surgeBar.style.cssText = [
    "position:absolute",
    "top:68px",
    "left:50%",
    "transform:translateX(-50%)",
    "background:rgba(150,36,24,0.88)",
    "border:1px solid rgba(255,190,120,0.75)",
    "border-radius:12px",
    "padding:8px 18px",
    "color:#fff5e6",
    "font-size:13px",
    "font-weight:600",
    "display:none",
    "box-shadow:0 0 22px rgba(255,120,60,0.45)",
  ].join(";");
  root.appendChild(surgeBar);

  // 3. Bottom contextual [E] prompt
  const promptBox = document.createElement("div");
  promptBox.style.cssText = [
    "position:absolute",
    "bottom:148px",
    "left:50%",
    "transform:translateX(-50%)",
    "background:rgba(10,28,38,0.86)",
    "border:1px solid rgba(255,212,120,0.65)",
    "border-radius:999px",
    "padding:7px 18px",
    "color:#fff3d4",
    "font-size:13px",
    "font-weight:500",
    "display:none",
    "box-shadow:0 6px 18px rgba(0,0,0,0.4)",
  ].join(";");
  root.appendChild(promptBox);

  // 4. Transient guidance toast
  const toastBox = document.createElement("div");
  toastBox.style.cssText = [
    "position:absolute",
    "top:118px",
    "left:50%",
    "transform:translateX(-50%)",
    "background:rgba(12,34,46,0.84)",
    "border:1px solid rgba(110,230,248,0.45)",
    "border-radius:10px",
    "padding:7px 16px",
    "color:#d8f8ff",
    "font-size:13px",
    "opacity:0",
    "transition:opacity 0.25s ease",
  ].join(";");
  root.appendChild(toastBox);

  (mountParent || document.body).appendChild(root);

  let toastTimer = null;

  return {
    show() {
      root.style.display = "block";
    },
    hide() {
      root.style.display = "none";
    },
    showToast(text, durationMs = 3600) {
      toastBox.textContent = text;
      toastBox.style.opacity = "1";
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastBox.style.opacity = "0";
      }, durationMs);
    },
    update({ state, promptText = "", surgePhase = "idle", surgeCountdownSec = 0, carryingCore = false, inSafeAlcove = false, inLakebed = false }) {
      const s = state.sealsUnlocked;
      const done = Number(s.eastTide) + Number(s.westMist) + Number(s.northEcho);
      const badge = (ok, label) => `<span style="color:${ok ? "#6ee7b7" : "#94a3b8"}">${ok ? "●" : "○"} ${label}</span>`;
      const coreTag = carryingCore ? `<span style="color:#fcd34d">· 手持湖底光核</span>` : "";
      const targetAbove = carryingCore || s.eastTide;
      const nextObjective = (inLakebed && targetAbove)
        ? "你在湖底：走进周围任意发光青色上升水柱即可回到中层，或按 [R] 直接回中层石桥"
        : !s.eastTide
        ? (carryingCore
          ? "当前目标：将湖底光核送至东侧高台祭坛（可切高水位或乘东区气旋）"
          : state.waterLevel !== 0
            ? "当前目标：按 [E] 切至「低水位」露出东侧湖底光核（避开东区暗流）"
            : "当前目标：前往东侧湖底拾取金色光核，暗涌来袭时躲入暖色石拱")
        : !s.westMist
          ? "当前目标：前往西侧平台按 [E] 旋转古石镜，将青色光束引向中央星塔"
          : !s.northEcho
            ? "当前目标：走入北侧发光回声石环，按 [E] 敲第一音，1.2 秒后再按 [E] 共鸣解封"
            : !state.climaxCompleted
              ? "当前目标：三道封印已解！观察中央星塔开启天窗并升起螺旋石阶"
              : "当前目标：沿螺旋石阶或中庭气旋登顶触碰沉星核心（也可探索星图密室）";
      topBar.style.flexDirection = "column";
      topBar.style.gap = "4px";
      topBar.innerHTML = [
        `<div style="display:flex;align-items:center;gap:14px">`,
        `<strong style="color:#7ef2ff">沉星镜渊</strong>`,
        `<span>封印 ${done}/3：${badge(s.eastTide, "东·潮汐")} ${badge(s.westMist, "西·光镜")} ${badge(s.northEcho, "北·回声")}</span>`,
        `<span style="color:#fde68a">水位：${WATER_LABELS[state.waterLevel] ?? "中水位"}</span>`,
        coreTag,
        `</div>`,
        `<div style="font-size:12px;color:#cdeefb;opacity:0.95">${nextObjective}</div>`,
      ].join("");

      if (promptText) {
        promptBox.textContent = promptText;
        promptBox.style.display = "block";
      } else {
        promptBox.style.display = "none";
      }

      if (surgePhase === "warning") {
        surgeBar.style.display = "block";
        surgeBar.style.background = inSafeAlcove ? "rgba(18,92,68,0.88)" : "rgba(150,36,24,0.88)";
        surgeBar.textContent = inSafeAlcove
          ? `✓ 已进入避水石拱（暗涌 ${Math.ceil(surgeCountdownSec)} 秒后经过）`
          : `⚠ 地下暗涌 ${Math.ceil(surgeCountdownSec)} 秒后袭来！快躲入发光的暖色避水石拱或高台`;
      } else if (surgePhase === "surge") {
        surgeBar.style.display = "block";
        surgeBar.style.background = inSafeAlcove ? "rgba(18,92,68,0.88)" : "rgba(175,30,22,0.92)";
        surgeBar.textContent = inSafeAlcove
          ? "✓ 激流正在洞道奔涌，避水石拱内安全"
          : "🌊 地下激流正在冲刷东区水道！";
      } else {
        surgeBar.style.display = "none";
      }
    },
    dispose() {
      if (toastTimer) clearTimeout(toastTimer);
      root.remove();
    },
  };
}
