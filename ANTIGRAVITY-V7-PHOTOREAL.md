# 《林间溪谷》V7 实拍扫描 PBR + 真实森林 HDRI + 深度 GTAO 精致画质升级包

本包彻底解决 WebGL 场景的“塑料感”，从底层资产升级为 **CC0 1.0 实拍扫描 PBR 四件套 + 真实森林/湖畔 HDRI 环境反射 + 8-Tap 深度屏幕空间接触阴影（GTAO）**：

1. **一键拉取真实 CC0 扫描素材（`source/scripts/fetch_photoreal_cc0_assets.py`）**：
   - 自动从 Poly Haven 官方接口下载 4 套实拍森林/湖畔 1K `.hdr` 环境光（`morning`/`day`/`dusk`/`twilight`）和 6 套实拍 1K WebP 扫描 PBR 贴图（森林腐殖土、碎石小径、老松树皮、风化原木、湿青苔岩、古殿青石），并自动打包 `ORM`（AO + Roughness）图。
2. **真 HDRI 环境反射（`source/valley-ibl-hdri.js`）**：
   - 替代原有纯色渐变球，让水面、湿石、木头、树叶和青铜映出真实的树冠与云影反射（缺文件时自动无感回退）。
3. **防平铺 + 近景微细节 PBR（`source/pbr-surface-loader.js`）**：
   - 加载 1K WebP 扫描四件套，并注入 2-tap 随机旋转防平铺与 `10m` 内高频微粒细节，消除大地形重复格子感。
4. **深度物理接触阴影（`source/valley-gtao-pass.js`）**：
   - 桌面端开启 `DepthTexture` + 8-Tap 屏幕空间接触阴影，让石头底缝、树根、草丛根部和木桥接缝长出真实的物理暗部。
5. **CC0 模型保留贴图改造指引**：
   - 在 `source/scripts/process_cc0_assets.py` 中移除 `set_smooth_and_strip_materials` 并改为 `export_materials="EXPORT"`、`export_image_format="WEBP"`、`export_image_quality=85`，配合 `gltfpack -cc` 重新导出 8 个 Poly Haven 岩石/倒木/树桩 `.glb`，彻底告别“糊成彩泥的顶点色”。

## 交给 Antigravity 的一键执行指令

```text
请解压并合入 forest-valley-photoreal-assets-v7.zip 到当前仓库，按以下顺序完成实拍级画质升级：
1. 运行 python source/scripts/fetch_photoreal_cc0_assets.py 下载 4 套 1K CC0 森林 HDRI 到 source/public/hdri/ 和 6 套 1K WebP 实拍扫描 PBR 贴图到 source/public/pbr/（确认 source/build.mjs 会将 public/hdri 与 public/pbr 复制到 world/assets/）。
2. 在 source/scene.js 中用 createRealHdriEnvironment(renderer, valleyEnv) 替换原程序化 IBL；在 source/surface-kit.js 中优先加载 loadPhotogrammetryPbrSet() 实拍扫描贴图，并对 groundMaterial、rockMaterial、woodMaterial、barkMaterial 调用 applyAntiTilingMicroDetail()。
3. 在 source/valley-grade.js 桌面端为 sceneFrame 附加 THREE.DepthTexture，并在后处理链中接入 createValleyGtaoMaterial()（移动端保持跳过以稳帧）。
4. 修改 source/scripts/process_cc0_assets.py 保留原版 UV 与 WebP PBR 贴图导出（不再 export_materials="NONE"），如本机有 Blender 则重新导出岩石/倒木/树桩 .glb。
5. 在 source/ 目录执行 npm run build && npm test，验证全部测试通过后启动本地预览验收真实感提升。
```
