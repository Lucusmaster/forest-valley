# 林间溪谷 · Forest Valley

林间溪谷是一款用 Three.js 制作的第一人称自然探索游戏。你可以沿溪走到月湖，和居民说说话，在芦岸垂钓，在营地做一件手作，或在观景坡放一盏天灯。

## 运行

克隆或下载仓库后，需要支持 WebGL 2 的浏览器。从项目根目录启动静态服务器。

```sh
python -m http.server 4173 --bind 127.0.0.1
```

打开 [本机游戏](http://127.0.0.1:4173/world/index.html)。预构建的网页位于 `world/`。进度保存在当前浏览器，无需注册或连接原平台。

- 电脑用 WASD 移动，鼠标环顾，E 互动。左上角小地图和 M 键可以打开地图，右上角目标卡和 G 键可以开关指路。按 Alt 可临时使用鼠标指针。
- 手机上用左下角摇杆移动，拖动画面右侧环顾，靠近物件后点互动按钮。

## 开发

使用 Node.js 22+ 和 npm。在仓库根目录执行下面的命令。测试读取构建成品，因此先构建再测试。

```sh
cd source
npm ci
npm run build
npm test
```

源码位于 [source](source)，自建联机房间服位于 [server/valley-room](server/valley-room)。默认可让同一浏览器里的多个标签页通过 BroadcastChannel 相遇。跨设备联机需要启动房间服。

```sh
node server/valley-room/node-server.mjs
```

本机测试可打开 [联机入口](http://127.0.0.1:4173/world/index.html?ws=ws%3A%2F%2F127.0.0.1%3A8787)。跨设备部署时，在房间服前配置 HTTPS 反向代理，再用 `?ws=wss://你的房间服域名` 接入。房间服务是临时会话中继，各客户端的单人进度仍保存在各自浏览器。

### 渲染性能采样

进入游戏并等场景加载完成后，可在浏览器开发者工具的控制台采样。对比两次采样时，固定画质档位、窗口尺寸、镜头、天气和场景。

```js
__VALLEY_DEBUG__.startPerformanceCapture({ frames: 180 })
__VALLEY_DEBUG__.getPerformanceCapture()
```

`state` 显示为 `complete` 时结果已收齐。可用 `stopPerformanceCapture()` 提前结束。结果包含帧间隔、主线程耗时、提交次数、三角面数、Shader Program 数，以及按 Pass 记录的 CPU 和 GPU 耗时。间歇刷新的阴影可用 `gpuMeanPerSampledFrameMs` 比较摊到每帧的成本。浏览器未提供 GPU 计时扩展时，GPU 耗时为空，CPU 和提交统计仍可用。

## 媒体与许可

开放版提供六张使用程序绘制卡面的风物卡。自然环境音和乐器音由 Web Audio 合成。原版配乐录音和开导卡插画由原项目单独管理。若要启用自有录音，将授权音轨放到 `source/public/music/`，采用 [music-library.js](source/music-library.js) 里的文件名，并在 `source/index.html` 加载主脚本前设置 `window.__VALLEY_MUSIC_BASE__ = "./assets/music"`，然后重新构建。

林间溪谷的原创源码和本文档使用 [MIT License](LICENSE)。场景素材及第三方依赖保留各自的许可和署名，见 [素材来源与许可](ASSET-LICENSES.md) 和 [第三方许可](source/public/THIRD-PARTY-LICENSES.txt)。
