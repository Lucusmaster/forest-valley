# 素材来源与许可

本页记录独立开源版随附的素材。原版配乐录音与开导卡插画独立管理。

| 资源 | 作者与来源 | 许可与改动 | 署名要求 |
| --- | --- | --- | --- |
| `world/assets/mirror-bay.webp`、`source/public/mirror-bay.webp` | 本站的镜水湾实时渲染截图 | 去除界面层后截帧，转存 WebP | 适用下列场景素材来源 |
| `source/gouache-sky.webp`，内嵌于 `world/assets/world.js` | 内置 ImageGen 生成的原创水粉夕照全景 | 1536×768 WebP，天空和水面环境反射共用。使用权限依生成服务适用条款 | 未额外附加第三方署名 |
| `source/public/valley.webp`、`source/horizon.webp` | 内置 ImageGen 生成的历史版封面和暮色全景 | 保存在源码中供历史对照，当前入口使用实景截图 | 同上 |
| `source/foliage-atlas.webp`，内嵌脚本 | 本任务内置 ImageGen 生成的透明枝叶图集 | 带 Alpha 的 WebP，提示词见源码 | 未额外附加第三方署名 |
| `source/moss.webp`、`source/slate.webp`，内嵌于 `world/assets/world.js` | 为镜水湾原创生成的湿苔土层与层状板岩色彩纹理 | 各为 768×768 WebP，运行时本地平铺。使用权限依生成服务适用条款 | 未额外附加第三方署名 |
| `source/models/*.glb`，内嵌于 `world/assets/world.js` | Blender 5.4 原创建模与雕刻（白鹭、麦穗鱼、鲫鱼、马口鱼、蜻蜓、林蝶、竹钓竿与浮漂、鱼篓与木凳、睡莲花冠、层叠菌盖、观景石） | 随本项目源代码交付，脚本见 `source/scripts/build_custom_models.py` | 无外部素材署名 |
| `source/models/rock_cliff.glb`、`rock_boulder_*.glb`、`rock_crag.glb`、`fallen_log.glb`、`tree_stump.glb`、`lantern.glb`，内嵌于 `world/assets/world.js` | Poly Haven CC0 开源模型（`rock_face_01`、`rock_moss_set_01`、`dead_tree_trunk`、`tree_stump_01`、`wooden_lantern_01`），经 Blender 5.4 减面与顶点色重烘焙 | CC0 1.0，处理脚本见 `source/scripts/process_cc0_assets.py` | CC0 无强制署名 |
| `source/meadow-masks.webp` | ekatober 的 [Grass Shader Playground 草叶遮罩](https://github.com/ekatober/grass-shader-playground#assets-and-references) | CC0 1.0。选取 `grass4_mask_01.png` 与 `grass4_mask_02.png` 中的四种轮廓，裁切和重新拼版 | CC0 无强制署名 |
| `surface-kit.js` 中程序纹理 | 本项目编写的确定性 Canvas 纹理 | 在浏览器本地生成木材、树皮等表面细节 | 无外部素材署名 |
| `scene.js`、`ravine.js`、`vegetation.js`、`woodland-details.js`、`trail-moments.js` 中地形、岩壁与瀑布、树丛、倒木、桥、路牌和竹铃 | 本项目编写的程序几何与着色器 | 随本项目源代码交付 | 无外部素材署名 |
| `valley-grade.js`、`creek-mist.js` | 本项目编写的色调、高光柔辉与薄雾着色器 | 随本项目源代码交付 | 无外部素材署名 |
| `wetland.js`、`ecology.js`、`valley-sky.js` | 本项目编写的睡莲、芦苇、溪鱼、白鹭、蜻蜓程序网格、动画和天光着色器 | 随本项目源代码交付 | 无外部素材署名 |
| `map.js` 与 `地图总览.png` | 从同一高度场和路线绘制 | 本任务生成的地图与标注 | 无外部素材署名 |
| `audio.js` 中声音 | Web Audio 程序合成 | 使用噪声、振荡器、滤波及包络生成，无外部录音 | 无外部素材署名 |
| 页面图标、`mark.svg` | 本任务编写的 SVG 路径 | 随本项目源代码交付 | 无外部图标库署名 |
| Three.js 0.180.0 与 Reflector | three.js authors，npm 包 `three` | MIT，打包到 world.js，保留完整许可副本 | 复制分发时保留 MIT 许可与版权声明 |
| esbuild 0.25.12 | Evan Wallace，npm 包 `esbuild` | MIT，仅为构建依赖 | 分发该依赖时保留其许可与版权声明 |
| 页面与路牌字体 | 浏览设备的系统字体 | 使用系统字体，不嵌入字体文件 | 遵循设备字体许可 |

Three.js 的完整许可副本见 `world/assets/THIRD-PARTY-LICENSES.txt`。源码依赖由锁定文件恢复，依赖包自身保留其原始许可。

以 Kevin Ngo 创作的《What the Water Keeps》中的夕照水景、灯光和分区生物为设计参考。视觉与交互按溪谷原有步行地图实现，资源来源见上表。dill-lk 仓库的 MIT 许可适用于该仓库作者编写的重建代码与文档，原作的模型、美术、音乐及标识各有其权利归属。 [原作试玩](https://what-the-water-keeps.vercel.app/) · [参考仓库许可](https://github.com/dill-lk/What-the-Water-Keeps/blob/main/LICENSE)
