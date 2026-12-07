import assert from "node:assert/strict";
import test from "node:test";
import { HalfFloatType, PerspectiveCamera, Scene, UnsignedByteType } from "three";
import { CINEMA_PRESET_LIST } from "../cinema-color-presets.js";
import { createCreekReflection } from "../creek-reflection.js";
import { createValleyGrade } from "../valley-grade.js";

function setup({ mobile, hdr }) {
  const renders = [];
  let target = null;
  const renderer = {
    extensions: { has: () => hdr },
    domElement: { width: 1477, height: 682 },
    getPixelRatio: () => 1.75,
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value; },
    info: { autoReset: true, reset() {} },
    render(scene) {
      renders.push({ scene, target, size: target ? [target.width, target.height] : null });
    },
  };
  const scene = new Scene();
  const grade = createValleyGrade(renderer, scene, new PerspectiveCamera(), mobile);
  grade.resize(844, 390);
  return { scene, renders, grade };
}

test("touch exploration renders directly; every preset and the shutter share one photography target", () => {
  for (const hdr of [true, false]) {
    const { scene, renders, grade } = setup({ mobile: true, hdr });
    assert.equal(createCreekReflection(null, true), null);
    grade.render();
    assert.deepEqual(renders.splice(0), [{ scene, target: null, size: null }]);

    function assertPhotoPath() {
      assert.equal(renders.length, 2);
      assert.equal(renders[0].scene, scene);
      assert.deepEqual(renders[0].size, [1477, 682]);
      assert.equal(renders[0].target.texture.type, hdr ? HalfFloatType : UnsignedByteType);
      assert.equal(renders[0].target.depthTexture, null);
      assert.equal(renders[1].target, null);
      renders.length = 0;
    }

    grade.render(undefined, true);
    assertPhotoPath();
    assert.equal(grade.getTargetStats().fastPath, true);
    for (const { id } of CINEMA_PRESET_LIST) {
      assert.equal(grade.setCinemaPreset(id, { instant: true }), true);
      assert.equal(grade.getCinemaPreset(), id);
      grade.render();
      assertPhotoPath();
      assert.equal(grade.getTargetStats().fastPath, false);
    }
    assert.equal(grade.setCinemaPreset(null), true);
    assert.equal(grade.getCinemaPreset(), null);
    grade.render();
    assert.deepEqual(renders.splice(0), [{ scene, target: null, size: null }]);
    grade.dispose();
  }
});

test("desktop high retains its depth, AO, bloom, composite and cinema passes", () => {
  const { scene, renders, grade } = setup({ mobile: false, hdr: true });
  assert.equal(grade.getCinemaPreset(), "fujifilm-velvia");
  grade.render();
  assert.equal(renders.length, 7);
  assert.equal(renders[0].scene, scene);
  assert.ok(renders[0].target.depthTexture);
  assert.equal(renders[0].target.texture.type, HalfFloatType);
  assert.equal(renders.at(-1).target, null);
  grade.dispose();
});
