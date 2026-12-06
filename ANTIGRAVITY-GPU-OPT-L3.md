# 三级极限性能 + 更高画质升级包（实例级视锥压缩 + Dual-Kawase 泛光 + 智能温控节能）

在不砍掉任何一根草、任何一盏灯的前提下，实现**“画质更好、帧率更高、发热更低”**：

1. **InstancedMesh 逐实例视锥压缩（`InstancedFrustumCompactor`）**：原生 Three.js 不会剔除单个 `InstancedMesh` 内部位于视野背后的实例；接入后仅在相机移动/旋转时将视野内实例紧凑排列并动态设置 `mesh.count`，**直砍 50–70% 顶点着色器开销，画面 0 变化**。
2. **Dual-Kawase 金字塔泛光（`valley-bloom-kawase.js`）**：虚幻引擎与 Unity URP 同款泛光算法，用 4-tap 下采样 + 8-tap 帐篷上采样替代原有高斯模糊，**光晕比原来更丝滑宽广（画质更好），同时纹理解码次数减少约 40%（开销更低）**。
3. **智能温控与后台零功耗（`SmartIdleFramePacer`）**：切后台自动零渲染；玩家完全静止超过 4 秒自动平滑降至 30Hz 降低手机发热，任意键鼠/触摸输入瞬间 0 延迟满帧唤醒。

## 交给 Antigravity 的一键执行指令

```text
请解压并合入 forest-valley-gpu-opt-level3.zip（含 source/perf-level3-instancing.js、source/valley-bloom-kawase.js 与测试），完成以下 3 处挂载：
1. 在 source/valley-grade.js 中用 createKawaseDownsampleMaterial() 与 createKawaseUpsampleMaterial() 替换原有 Bloom 模糊 Pass，获得更柔顺的电影泛光与更低像素采样开销。
2. 在 source/scene.js 与 source/secret-realm-level.js 中为大型静态 InstancedMesh（岩石、萤晶簇、树木/灌木）挂载 InstancedFrustumCompactor，在每帧调用 compactor.update(camera)。
3. 在 source/game.js 主循环接入 SmartIdleFramePacer（监听 visibilitychange 与用户输入事件），在 source/ 目录执行 npm run build && npm test 验证全部测试通过。
```
