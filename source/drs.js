export class DynamicResolutionController {
  constructor({ mobile = false } = {}) {
    this.targetMs = 1000 / (mobile ? 48 : 55);
    this.reset();
  }

  reset() {
    this.scale = 1;
    this.frameMsEma = 0;
    this.over = this.under = this.cooldown = 0;
  }

  update(frameMs, enabled = true, targetDpr = 1) {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return false;
    const elapsed = Math.min(frameMs, 120) / 1000;
    this.frameMsEma = this.frameMsEma
      ? this.frameMsEma + (Math.min(frameMs, 120) - this.frameMsEma) * (1 - Math.exp(-elapsed / .18))
      : Math.min(frameMs, 120);
    if (!enabled) return false;
    this.cooldown = Math.max(0, this.cooldown - elapsed);
    this.over = this.frameMsEma > this.targetMs ? this.over + elapsed : 0;
    this.under = this.frameMsEma < 14.5 ? this.under + elapsed : 0;
    if (this.cooldown > 0) return false;
    const minimum = Math.min(1, Math.max(.8, .85 / targetDpr));
    const next = this.over >= .7 ? Math.max(minimum, this.scale - .08)
      : this.under >= 2.8 ? Math.min(1, this.scale + .04) : this.scale;
    if (Math.abs(next - this.scale) < 1e-9) return false;
    this.scale = next;
    this.over = this.under = 0;
    this.cooldown = .6;
    return true;
  }

  pixelRatio(targetDpr) { return Math.max(.85, targetDpr * this.scale); }
}
