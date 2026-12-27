# 回声日记 · iOS 构建与验收

项目在 `ios/App/App.xcodeproj`，共享方案为 `App`。首版面向 iOS 15.4 及以上的 iPhone 和 iPad，当前版本号为 1.0。包标识 `com.wangkaiming.echodiary` 是工程默认值，需要在发行主体名下确认可注册。脚本不会注册应用、签订协议或向 Apple 发送构建。

## 准备环境

在 macOS 的 `mobile` 目录运行。使用 Node 24 和符合 [Apple 提交要求](https://developer.apple.com/support/upcoming-requirements/) 的完整 Xcode。构建时检查 Xcode 和 iOS SDK 均为 26 或更高版本。只做静态检查可用 Xcode Command Line Tools。

```sh
npm ci
npm run stage
npx cap sync ios
./apple-build.sh check
```

静态检查覆盖标识、插件、权限、隐私清单、离线资源、图标、资源引用、Swift 语法和共享方案。修改网页或移动端桥接后重做资源生成和同步。重绘 iOS 图标时执行 `node icons.mjs --ios-icon-only`，结果为无透明通道的 1024 × 1024 RGB PNG。

## 无需会员的两项构建

```sh
OUT="$(mktemp -d "$HOME/Downloads/EchoDiary-iOS.XXXXXX")"
./apple-build.sh simulator "$OUT"
./apple-build.sh unsigned-archive "$OUT"
```

- `simulator/App.app` 供同一架构的 iOS 模拟器运行。选定测试用模拟器后，用 `xcrun simctl install "$UDID" "$OUT/simulator/App.app"` 安装并用 `xcrun simctl launch "$UDID" com.wangkaiming.echodiary` 打开。
- `unsigned/EchoDiary.xcarchive` 验证真机架构的 Release 构建。它缺少签名，不能用作真机安装包或直接上传 TestFlight。
- 脚本会检查成品中的离线资源与当前 `www` 一致，并检查主程序、设备族、版本、SDK、Capacitor 和 Cordova 的隐私清单。每轮请使用新的输出目录。

## 模拟器截图

在 `mobile` 目录执行 `python3 -B apple-screens.test.py` 可以离线复现模拟器清理超时。测试确认已校验的截图只计一次，损坏的图片仍会报错。若日志有清理告警，检查下一场景是否恢复干净的安装环境。最终逐图核对系统横幅、弹窗和内容遮挡。

在已安装 iOS 模拟器运行时的 Mac 上执行 `./apple-screens.sh "$OUT/simulator/App.app" "$OUT"`。脚本新建临时 iPhone 和 iPad，检查设备标识及随机名称，逐个场景向临时应用副本注入虚构日记，重签、冷启动，收到页面就绪信号后抓取整屏 PNG。每种设备完成后仅清理本次新建的模拟器。原始构建和已有模拟器保持不变。

检查 `$OUT/apple-screens.json` 中两端的 `complete` 和 `errors`，再人工查看 `iphone` 和 `ipad` 下的 5 张图片。某个场景失败时，脚本会保留已成功的图片和原因，构建仍可单独下载。若需重新截图，请使用新的输出目录。

## 发行会员开通后

在 Xcode 里选择有权限的开发团队，确认 App ID、签名证书和描述文件可用。若包标识调整，先统一更新原生工程和 `capacitor.config.json`，再重新生成资源和同步。在当前终端设置 `APPLE_TEAM_ID`、`APPLE_BUNDLE_ID`、`APPLE_BUILD_NUMBER`，最后一项为本次构建的正整数版本，首次可用 1。无需把签名证书、密钥或账号密码放入仓库。

```sh
OUT="$(mktemp -d "$HOME/Downloads/EchoDiary-iOS.XXXXXX")"
./apple-build.sh signed-archive "$OUT"
open "$OUT/signed/EchoDiary.xcarchive"
```

脚本检查签名和内嵌描述文件。发行人员在 Xcode Organizer 核对团队与版本，执行 Validate App，确认后通过 App Store Connect 分发，先做 TestFlight 验收。归档成功和提审成功是两项独立结果。

## 提审前复核

- 在 iPhone 和 iPad 逐项验证离线冷启动、草稿恢复、横竖屏、日记删除、拒绝和允许麦克风、拍摄及附件选择、胶囊通知、分享和备份恢复。核实分享面板取消后不会残留出站任务。
- 仅用虚构日记录制截屏。可选用 6.9 英寸 iPhone 的 1320 × 2868 与 13 英寸 iPad 的 2064 × 2752 竖屏规格，核对 [Apple 截图要求](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)。
- 原生本机版的隐私清单声明无跟踪，收集类型为空。[Filesystem 插件](https://capacitorjs.com/docs/apis/filesystem) 在应用容器内处理分享临时文件，文件时间戳用途标识为 `C617.1`。用归档隐私报告和真机网络行为复核最终版本，再按 [App 隐私定义](https://developer.apple.com/app-store/app-privacy-details/) 填写商店问卷。网页、服务端与本机版需分开核实。
- 核实隐私政策、支持页和审核联系信息，按实际软件填报年龄分级与 [出口合规](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/)。工程没有预填加密豁免声明。
