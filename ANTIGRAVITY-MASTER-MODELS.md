# 《林间溪谷》全量建模升级总包（一键生成 + 全仓库批量抛光）

本总包合并了全部 6 个 Blender 5.4 脚本，一条命令即可完成**所有新英雄模型生成 + 全仓库全部 `.glb` 工业级精修**：

- `source/scripts/run_all_model_upgrades.py`：一键总控入口脚本
- `source/scripts/build_traveler_avatar_v2.py`：主角 V2 精雕模型（3 件：封闭贴合式兜帽、褶皱斗篷、六角宫灯）
- `source/scripts/build_secret_realm_models.py`：水帘秘境英雄模型（10 件：古塔、古镜、水闸碑、回声钟、火盆、7 棱柱晶簇、浮舟、星砂鱼、16 瓣巨莲桥、三环星盘）
- `source/scripts/build_overworld_hero_models.py`：大世界英雄模型（6 件：乌龟、狐狸、树桩、河卵石篝火、古石灯笼、雕花桥柱）
- `source/scripts/studio_mesh_polish.py` + `source/scripts/polish_all_existing_glbs.py`：对 `source/models/` 全部 `.glb` 自动执行细分平滑 / 2 段倒角 / 加权法线 / Smart UV / 2 环 AO 与 Meshopt 压缩

## 交给 Antigravity 的一键执行指令

```text
请解压并把 forest-valley-master-modeling-pack.zip 中的 source/scripts/*.py 复制到仓库对应目录，然后：
1. 执行一条总控命令：blender --background --python source/scripts/run_all_model_upgrades.py，自动生成全部 19 件新增精雕 .glb 并对 source/models/ 下所有 .glb 完成批量工业级抛光。
2. 将新增的 .glb（traveler_v2_*.glb、realm_lotus_bridge.glb、realm_astrolabe.glb、resident_*.glb、camp_*.glb、garden_*.glb）注册到 source/model-kit.js 的 ASSET_URLS 中并挂接到对应场景模块。
3. 在 source/ 目录执行 npm run build && npm test，验证全部测试通过并附上 source/models/mesh-audit-report.json 的优化前后汇总。
```
