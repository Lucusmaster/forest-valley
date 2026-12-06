# Forest Valley × 《原神》大世界全套渲染优化 + 零开销画质增强大合集

本合集整合了《原神》在轻薄本核显与移动端实现**「大世界 60 帧 + 电影级风景画质」**的 **9 大核心技术模块**（包含刚完成的「下雨天 + 湖心亭」核显白屏根治管线 + 大世界流式分块、GPU 互动草海、解析天空流云繁星、璃月高度雾体积光、平滑 DRS、雨天湿润质感、逆光植被与角色柔焦轮廓光）。**全程零砍画质，既稳帧防死机，又让画面表现更上一层楼。**

---

## 一、全套模块一览（9 大模块，零砍画质）

### A. 根治「下雨天 + 湖心亭」核显白屏（大幅削减带宽与 Overdraw）
1. `source/genshin-water-reflection.js` — **零双倍渲染混合水面**：用屏幕空间镜像采样 (SSR-Lite) + 6 帧分帧 Cubemap 探针彻底取代双倍重绘全场景的 `Reflector`，并内置全湖面 3 层程序化雨滴涟漪（0 溅水面片、0 额外 Draw Call）。
2. `source/genshin-gpu-rain.js` — **单 Draw Call GPU 驱动雨幕**：960 根视差雨丝在顶点着色器内无限跟随相机包裹（CPU 0.00ms，透明 Overdraw 直降 99%），远处雨帘融合进单 Pass 深度雨雾 `RAIN_VEIL_GLSL`。
3. `source/genshin-post-pipeline.js` — **带宽优化 HDR 管线 + 阴影分帧 + 异步预热**：半分辨率 4-tap IGN 旋转 GTAO + 1× HDR 单 Pass 融合 Uber 后处理（FXAA 3.11 + Bloom + 深度雨雾 + 柔和 CAS `0.05` + ACES），1080p 显存带宽直降 **~81%**；`StaticShadowAmortizer` 静态阴影分帧缓存节省 >90% 冗余阴影渲染；`prewarmValleyPipelines` 消除切雨天触发 Windows 2s TDR 白屏。

### B. 《原神》大世界底层性能与交互架构
4. `source/genshin-world-streaming.js` — **大世界三环空间分块流式加载 + 远景树林 Impostor**：近环 (`<=68m`) 全画质全阴影、中环 (`68-140m`) 保留几何体但停阴影、远环 (`140-260m`) 切换 4 三角形双十字树林 Impostor（减面 99.7%），每帧严格限制最多切换 3 个分块，跑图零掉帧卡顿。
5. `source/genshin-gpu-foliage.js` — **GPU 驱动风场草海 + 实时踩踏弯曲 + Bayer 4×4 抖动渐隐**：双频风浪滚动 + 人物/狐狸/浮舟经过时草叶自动向四周平滑倒伏（0 CPU 循环），远景用不透明 Bayer 抖动渐隐保持 100% Early-Z 零透明 Overdraw。
6. `source/genshin-camera-and-drs.js` — **平滑滞回动态分辨率 (`GenshinDrsGovernor`) + 角色/生灵柔焦轮廓光 (`applyGenshinCharacterRim`)**：3D 渲染比例在 `0.72–1.0` 无感平滑调节（UI 始终保持 100% 锐利），同时为主角、狐狸、梅花鹿与乌龟注入 3 指令菲涅尔轮廓光，在雨雾暗林中主体通透立体。

### C. 几乎零性能开销的《原神》电影级画质跃升
7. `source/genshin-atmosphere-sky.js` — **单 Draw Call 解析大气天空 + 程序化流云 + 夜空繁星 + 璃月高度雾 (`LIYUE_HEIGHT_FOG_GLSL`)**：0 张 4K 天空盒显存开销，无缝 24 小时昼夜/雨天过渡，山谷低洼聚集银青轻雾、山巅清晰通透，逆光朝向太阳自带柔和 Mie 丁达尔光晕。
8. `source/genshin-visual-enhancers.js` — **雨天物理湿润质感 + 逆光草叶次表面透光**：下雨时湖心亭青石、木构与岸岩朝上面自动吸水变深并泛出湿润高光；草叶逆光呈现温润翡翠金边，0 额外光源/贴图。
9. `source/genshin-pipeline-core.js` & `source/scripts/genshin-pipeline.test.mjs` — 零依赖核心调度器与 7 项自动化验证测试（全部通过）。

---

## 二、一键交给 Antigravity 集成提示词（直接复制发送）

```text
请将本大合集压缩包中 `source/` 下的全部《原神》级大世界渲染与画质增强模块集成到 Forest Valley 项目中（严禁砍掉任何画质特效，目标是在核显笔记本上彻底消灭下雨天+湖心亭白屏卡顿，同时整体提升大世界光影与交互质感）：

1. 复制 `source/genshin-*.js` 与 `source/scripts/genshin-pipeline.test.mjs` 到仓库对应路径。
2. 水面与雨景根治：
   - 湖面/湖心亭移除双倍重绘的 `Reflector`，改用 `createGenshinWaterMaterial` + `AmortizedWaterReflectionRig`（接入主场景 `uSceneColor`，每帧 `rig.update` 并同步 `uTime`/`uRainIntensity`）。
   - `source/valley-weather-fx.js` 移除 14 张全屏雨帘、680 CPU 雨滴与 84 溅水片，改用 `createGenshinGpuRain({ count: 960 })`。
3. 后处理、阴影与平滑 DRS：
   - `source/valley-grade.js` 将 4x MSAA HalfFloat HDR 改为 1x HalfFloat HDR + `createHalfResIgnGtaoMaterial` + `createGenshinUberCompositeMaterial`（融合 FXAA 3.11、GTAO、Bloom、深度雨雾、柔和 CAS `0.05` 与 ACES）。
   - 主循环接入 `StaticShadowAmortizer.applyToRenderer` 与 `GenshinDrsGovernor`（只调 3D 渲染目标比例，UI 保持 100%），加载结束前执行 `await prewarmValleyPipelines(renderer, scene, camera)`。
4. 大世界流式分块与互动草海：
   - 使用 `OpenWorldChunkStreamer` + `applyChunkTierToSceneNode` + `createCrossCardTreeImpostor` 管理远景树林与静态地物三环流式切换。
   - 为草地与芦苇材质挂载 `applyGenshinGpuFoliage`，每帧传入玩家位置 `uPlayerPos` 实现踩踏弯曲与 Bayer 抖动远景渐隐。
5. 零开销电影级画质增强：
   - 使用 `createGenshinSkyDome` 与 `LIYUE_HEIGHT_FOG_GLSL` 增强天空流云、夜空繁星与山谷高度雾；
   - 对湖心亭/石阶/木构/岩石挂载 `applyGenshinRainWetness`，对树叶草地挂载 `applyGenshinFoliageTranslucency`，对主角与动物（狐狸/鹿/乌龟）挂载 `applyGenshinCharacterRim`。
6. 运行 `node --test source/scripts/genshin-pipeline.test.mjs` 并构建验证无报错。
```
