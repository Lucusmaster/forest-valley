# 大世界 + 秘境「自由游泳与自然浮力 + 可驾驶浮舟 + 湖底 360° 显眼上升光柱」升级包

彻底解决实机测试反馈的 3 个体验痛点：
1. **大世界与秘境自由游泳、自然浮在水面（`source/water-swim-controller.js`）**：
   - 放开 `source/terrain.js` 中 `canWalk` 的 `bankDistance(x, z) > -0.38` 入水拦截，允许自由涉水走入月湖、溪流与秘境镜湖；
   - 水深 `≥ 0.65m` 自动进入自然浮力游泳态：身体自然浮在水面（眼睛稳稳露出水面 `~0.6m`），`WASD` 带水波滑行惯性自由游泳，`Space` 向上游动或直接跃上岸边/石台/浮舟！
2. **浮舟不再是摆件，真正可驾驶 + 船上遥控水位（`source/spirit-raft-controller.js`）**：
   - 走近或游到浮舟旁按 `[E]` 上船掌舵，`WASD` 自由划船游遍整个秘境镜湖；
   - 在船上按 **`[Q]`**（或在任何位置靠近水闸碑 12m 内）可直接遥控切换全局水位（低/中/高），让浮舟稳稳托着你从湖底垂直升到高空祭坛与隐藏星图密室！
3. **彻底解决“低水位掉到湖底不知道干啥、上不去”**：
   - 在秘境湖底中庭四周（`(12,-4,12)`、`(-12,-4,12)`、`(-12,-4,-12)`、`(12,-4,-12)`）增设 **4 座极醒目的青金色「湖底上升水柱（Hydro-Lift Geyser）」**，360° 无论朝哪个方向都能一眼看见，走进去 1.5 秒直接托回中层石桥；
   - 当玩家身处湖底（`y < -1.5m`）且当前目标在中高层（如北侧回声环）时，顶部目标卡自动提示：`你在湖底：走进周围任意发光青色上升水柱即可回到中层，或按 [R] 直接回中层石桥`。

## 交给 Antigravity 的一键执行指令

```text
请解压并合入 forest-valley-swim-boat-rescue-v9.zip（含 source/water-swim-controller.js、source/spirit-raft-controller.js 与测试），按以下 4 处完成接线：
1. 在 source/terrain.js 的 canWalk(x, z) 中移除 bankDistance(x, z) > -0.38 的硬阻挡（保留 insideWorld 与栏杆/岩石碰撞体），允许玩家在大世界月湖/溪流与秘境中自由入水游泳。
2. 在 source/game.js 中实例化 WaterSwimController，在 tick 主循环的重力分支接入 swimCtrl.step(...)（传入当前 waterSurfaceY：大世界为 terrain.waterLevel，秘境为 secretRealm 的当前水面高度），支持自然浮力漂浮、WASD 自由游泳与 Space 跃上岸边/浮舟。
3. 在 source/secret-realm-level.js 中用 SpiritRaftController 接管浮舟：按 E 上下船、WASD 划船、船上按 Q 直接遥控切换全局水位；同时在湖底四周 (12,-4,12)、(-12,-4,12)、(12,-4,-12)、(-12,-4,-12) 放置 4 座始终开启的醒目青金色上升气旋光柱直通中层石桥，并在 HUD 中当 playerPos.y < -1.5 且目标在上方时显示清晰的回中层引导。
4. 在 source/ 目录执行 npm run build && npm test，确认全部测试（含新增 swim-and-raft-v9.test.mjs）全绿通过。
```
