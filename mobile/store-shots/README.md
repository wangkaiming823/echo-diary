# 回声日记 · 商店截图

五个场景围绕一次小型演出展开。从写下心情、重读第一排的笑脸，到按月回看、查看封存的信，最后从小云朵进入人生复盘。日记、昵称、日期和书签均为虚构测试数据。

## 本地预览

在仓库根目录运行。需 Node 24 和本机 Chrome。可用 `CHROME_BIN` 指定可执行文件路径。先选专用输出目录，命令会重新生成其中的同名图片和预览页。

```sh
npm --prefix mobile ci
npm --prefix qa ci
npm --prefix mobile run stage
node mobile/store-shots/capture.mjs /tmp/echo-screen-preview
```

打开 `/tmp/echo-screen-preview/index.html`，选择设备，点图查看原尺寸。只需一部分时可在输出目录后写 `iphone ipad` 或 `android harmony`。生成图保存在仓库外。

| 目录 | 竖屏像素 | 素材规格参考 |
| --- | --- | --- |
| iphone | 1320 × 2868 | [Apple 截屏规范](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) |
| ipad | 2064 × 2752 | [Apple 截屏规范](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) |
| harmony | 1080 × 1920 | [华为应用视觉素材规范](https://developer.huawei.com/consumer/cn/doc/agc-help-app-visual-asset-spec-0000002277607976) |
| android | 450 × 800 | [华为应用上传文件要求](https://developer.huawei.com/consumer/cn/doc/APPGallery-connect-References/agcapi-file-requirement-0000001158365071/) |

Playwright 用全新浏览器存储渲染 `mobile/www`，仅允许读取内存中的测试入口和本地安装资源。输出为原始像素的 RGB PNG。脚本检查尺寸、体积、关键控件、横向溢出、未处理的页面错误与外部请求。四组均为浏览器候选图，系统栏、字体和原生交互请再对照对应平台构建和[审核指南](https://developer.apple.com/cn/app-store/review/guidelines/)核验。若后台对地区、产品或设备有不同要求，按实际规格重新截图。

## 模拟器接入

只在新建的临时测试应用副本中，将 `scene.js` 放在应用的 `index.html` 旁。模拟器需使用新的测试容器，避免包含真实日记、已登录账号或历史草稿。测试入口在 `</body>` 前引入普通外链脚本。

```html
<script src="./scene.js" data-scene="1"></script>
```

按 1 到 5 依次冷启动，可复用该测试容器。也可以用 `window.__ECHO_SCENE` 或测试网址片段 `#scene=2` 选择场景。测试脚本通过现有日记存储接口写入样本，用与「写后续」相同的来源关联在日历和复盘中查看。模拟时钟为当地 2026 年 5 月 31 日 17 时 48 分。时间胶囊会移动，截图位置可能略有不同。

在引入脚本前监听 `window` 上的 `echo-shot` 事件，检查 `detail.status` 为 `READY`，并核对 `detail.scene`。失败时状态为 `ERROR`，原因见 `detail.message`。事件也会同步到页面标题和控制台。请保留出错日志并重试，避免将启动画面当成日记页。

测试脚本仅在本机离线壳中使用。不要将 `store-shots`、临时测试网页、模拟器截图用安装包或测试注入器带进发布包。正式归档从干净工作区独立构建。
