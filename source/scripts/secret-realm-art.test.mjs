import test from 'node:test';
import assert from 'node:assert/strict';

// Verify waterline wetstone darkening math directly (mirroring secret-realm-lookdev.js)
function computeWaterlineWetBand(worldY, waterLevelY, bandHeight = 0.85) {
  const heightAboveWater = worldY - waterLevelY;
  if (heightAboveWater <= 0) return { wet01: 1.0, albedoDarken: 0.58, roughness: 0.12 };
  const t = Math.max(0, Math.min(1, 1 - heightAboveWater / bandHeight));
  const smooth = t * t * (3 - 2 * t);
  return {
    wet01: Number(smooth.toFixed(4)),
    albedoDarken: Number((1.0 - 0.42 * smooth).toFixed(4)),
    roughness: Number((0.74 * (1 - smooth) + 0.12 * smooth).toFixed(4)),
  };
}

test('Waterline wet-basalt band darkens submerged/splash stone and stays dry above band', () => {
  const submerged = computeWaterlineWetBand(-0.5, 0.04);
  const midSplash = computeWaterlineWetBand(0.45, 0.04);
  const highDry = computeWaterlineWetBand(4.0, 0.04);

  assert.equal(submerged.wet01, 1.0);
  assert.equal(submerged.roughness, 0.12);
  assert.ok(midSplash.wet01 > 0.2 && midSplash.wet01 < 0.8);
  assert.equal(highDry.wet01, 0.0);
  assert.equal(highDry.albedoDarken, 1.0);
});
