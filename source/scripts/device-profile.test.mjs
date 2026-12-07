import test from "node:test";
import assert from "node:assert/strict";
import { classifyDeviceCapabilities, qualityDpr } from "../device-profile.js";

test("classifies high-end desktop GPU into tier 0 with 4x MSAA and 3072 shadows", () => {
  const p = classifyDeviceCapabilities({
    mobile: false,
    rendererString: "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Direct3D11)",
    hardwareConcurrency: 16,
    deviceMemory: 16,
    maxTextureSize: 16384,
    hasFloatColorBuffer: true,
    devicePixelRatio: 2,
  });
  assert.equal(p.initialTier, 0);
  assert.equal(p.isLowEnd, false);
  assert.equal(p.isSoftwareGL, false);
  assert.equal(p.shadowSize, 3072);
  assert.equal(p.msaaSamples, 4);
  assert.equal(p.maxAnisotropy, 8);
});

test("classifies SwiftShader software renderer into tier 2 with 0 MSAA and 512 shadows", () => {
  const p = classifyDeviceCapabilities({
    mobile: false,
    rendererString: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))",
    hardwareConcurrency: 8,
    deviceMemory: 8,
  });
  assert.equal(p.initialTier, 2);
  assert.equal(p.isLowEnd, true);
  assert.equal(p.isSoftwareGL, true);
  assert.equal(p.shadowSize, 512);
  assert.equal(p.msaaSamples, 0);
  assert.equal(p.maxDpr, 1.0);
});

test("classifies weak mobile / integrated GPU into tier 2 performance mode", () => {
  const mali = classifyDeviceCapabilities({
    mobile: true,
    rendererString: "Mali-G52 MC2",
    hardwareConcurrency: 4,
    deviceMemory: 4,
  });
  assert.equal(mali.initialTier, 2);
  assert.equal(mali.isLowEnd, true);
  assert.equal(mali.msaaSamples, 0);
  assert.equal(mali.maxAnisotropy, 2);

  const intel = classifyDeviceCapabilities({
    mobile: false,
    rendererString: "ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)",
    hardwareConcurrency: 4,
    deviceMemory: 4,
  });
  assert.equal(intel.initialTier, 2);
  assert.equal(intel.isLowEnd, true);
});

test("caps mobile DPR budgets for thermal headroom while preserving desktop DPR caps", () => {
  assert.equal(qualityDpr(0, true, 3), 1.35);
  assert.equal(qualityDpr(1, true, 3), 1.15);
  assert.equal(qualityDpr(2, true, 3), 1.0);
  assert.equal(qualityDpr(0, false, 2), 2.0);
  assert.equal(qualityDpr(1, false, 2), 1.45);
});
