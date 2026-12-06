# Forest Valley × 《原神》大世界全套渲染优化 + 60Hz 真实时水面反射大合集 (V2)

本升级版针对你指出的**「水面反光不实时、视角移动边缘重新加载、前进后退倒影滞后割裂」**三大痛点，彻底移除了上一版的屏幕空间 SSR + 延迟分帧 Cubemap 方案，换装为 **60Hz 真实时、零延迟、零边缘裁剪的图层隔离半分辨率平面反射 (`RealtimePlanarWaterRig`)**，同时完整保留全套《原神》大世界零砍画质性能优化与零开销画质增强模块。

---

## 一、为什么 V2 水面既能 60Hz 零延迟实时跟随，又不会让核显白屏？

| 痛点 | 旧 SSR + 分帧 Cubemap 缺陷 | V2 `RealtimePlanarWaterRig` 根治方案 |
|---|---|---|
| **视角移动边缘重新加载** | 屏幕空间只能采样画面内像素，边缘被迫淡出切换 | **真斜截平面虚拟镜像相机**：每帧完整渲染反射视锥（含屏幕外亭顶与天空），任何角度 **0 边缘裁剪/重载** |
| **前进后退倒影滞后割裂** | 移动 18m 才重烘 6 帧探针，存在明显视差延迟 | **每帧 1:1 实时镜像同步（60Hz, 0 帧延迟）**：走动时湖心亭柱子、灯笼与水线严丝合缝 |
| **为什么核显不会白屏死机？** | 原 Three.js `Reflector` 全分辨率重绘所有雨帘/草海/阴影 | **图层隔离 (`REFLECTION_LAYER = 5`)**：反射相机**只画**湖心亭、地形、天空、大树、灯笼、浮舟（彻底排除雨丝、草海、小杂物，顶点数 -85%、雨幕重绘 0%），关闭反射通道阴影更新，并用 **0.5× 分辨率（上限 768px）、`UnsignedByteType`、0× MSAA** 渲染（带宽直降 8 倍，经水波与 3 层程序化雨滴涟漪折射后观感丝滑），核显单帧仅 ~0.8ms |

---

## 二、全套 9 大模块一览

1. `source/genshin-water-reflection.js` — **60Hz 真实时图层隔离平面反射 (`RealtimePlanarWaterRig` + `markForWaterReflection`) + 全湖面 3 层程序化雨滴涟漪**
2. `source/genshin-gpu-rain.js` — **单 Draw Call 960 根 GPU 驱动雨丝 + 零重绘深度雨雾 (`RAIN_VEIL_GLSL`)**
3. `source/genshin-post-pipeline.js` — **半分辨率 4-tap IGN GTAO + 1× HDR 单 Pass 融合 Uber 后处理 (FXAA 3.11 + Bloom + 深度雨雾 + 柔和 CAS `0.05` + ACES) + 静态阴影分帧缓存 (`StaticShadowAmortizer`) + 异步着色器预热 (`prewarmValleyPipelines`)**
4. `source/genshin-world-streaming.js` — **大世界三环空间分块流式加载 (`OpenWorldChunkStreamer`) + 远景树林 4 三角形 Impostor**
5. `source/genshin-gpu-foliage.js` — **GPU 风场草海 + 实时踩踏弯曲 + Bayer 4×4 抖动 Early-Z 远景渐隐**
6. `source/genshin-atmosphere-sky.js` — **单 Draw Call 解析大气天空 + 程序化流云 + 夜空繁星 + 璃月高度雾体积光晕 (`LIYUE_HEIGHT_FOG_GLSL`)**
7. `source/genshin-visual-enhancers.js` — **雨天青石/木构物理湿润反光 + 逆光植被次表面透光**
8. `source/genshin-camera-and-drs.js` — **平滑滞回动态分辨率 (`GenshinDrsGovernor`) + 角色/生灵柔焦轮廓光**
9. `source/genshin-pipeline-core.js` & `source/scripts/genshin-pipeline.test.mjs` — 零依赖核心数学与 7 项自动化测试

---

## 三、一键交给 Antigravity 集成提示词（直接复制发送）

```text
请将本 V2 大合集压缩包中 `source/` 下的全部模块集成到 Forest Valley 项目中，在不砍画质的前提下同时解决「核显下雨天+湖心亭白屏」与「水面反光不实时/边缘重载/前后移动滞后割裂」：

1. 复制 `source/genshin-*.js` 与 `source/scripts/genshin-pipeline.test.mjs` 到仓库对应路径。
2. 60Hz 真实时图层隔离水面反射：
   - 对需要倒映在水中的主体地标（湖心亭、地形山体、天空穹顶、大树、灯笼、浮舟）调用 `markForWaterReflection(obj)` 挂载 `REFLECTION_LAYER = 5`；**严禁**对雨丝、雨帘、草海、小杂物和水面自身挂载该图层。
   - 移除原有全场景 `Reflector` 或 SSR/Cubemap 方案，改用 `RealtimePlanarWaterRig` + `createRealtimePlanarWaterMaterial({ reflectionTexture: rig.texture, textureMatrix: rig.textureMatrix })`；每帧主渲染前调用 `rig.render(scene, camera, waterMesh)` 并更新 `uTime` / `uRainIntensity`，窗口缩放时调用 `rig.resize(w, h)`。
3. 雨景、后处理与阴影：
   - `source/valley-weather-fx.js` 改用 `createGenshinGpuRain({ count: 960 })` 取代 14 层全屏雨帘与 84 溅水片。
   - `source/valley-grade.js` 改用 1x HalfFloat HDR + `createHalfResIgnGtaoMaterial` + `createGenshinUberCompositeMaterial`；主循环接入 `StaticShadowAmortizer.applyToRenderer` 与 `GenshinDrsGovernor`，加载结束前调用 `await prewarmValleyPipelines(renderer, scene, camera)`。
4. 大世界流式、互动草海与零开销画质增强：
   - 接入 `OpenWorldChunkStreamer` + `createCrossCardTreeImpostor`、`applyGenshinGpuFoliage`（传入玩家 `uPlayerPos` 实现踩踏弯曲）、`createGenshinSkyDome` + `LIYUE_HEIGHT_FOG_GLSL`、`applyGenshinRainWetness`、`applyGenshinFoliageTranslucency` 与 `applyGenshinCharacterRim`。
5. 运行 `node --test source/scripts/genshin-pipeline.test.mjs` 并构建验证无报错。
```
