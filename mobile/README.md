# 回声日记 · 移动端内测

三个工程共用仓库的 dist 客户端。正式包名尚未申请，当前使用 com.wangkaiming.echodiary。确定主体后，在三个工程和测试中统一替换，再由主体申请标识及签名。不要提交证书、私钥、签名配置或用户备份。

## 初始化

在 mobile 目录用 Node 24 执行以下命令。更新 dist 后重新同步。重绘图标可执行 node icons.mjs。

```sh
npm ci
npm test
npm run sync
```

| 平台 | 调试步骤 | 发布前检查 |
| --- | --- | --- |
| iOS | 安装完整 Xcode，执行 npx cap open ios。选择模拟器，真机调试需选择 Team | 确认 Bundle ID、隐私清单和权限说明，Archive 后上传 TestFlight |
| 华为 Android | 使用 JDK 21，执行 ./android-sdk.sh。阅读并自行决定是否接受 SDK 协议 | 在 Android Studio 为 release 生成签名 APK，离线保管密钥，检查无 GMS 设备 |
| 原生鸿蒙 | 在 DevEco Studio 打开 harmony，核对本机 SDK 与 API 12 基线，关联开发者项目并签名 | Stage / ArkTS 入口用 ArkWeb 打开本地资源。补齐录音授权、文件选择、系统分享和本地通知后构建签名 APP |

Android 脚本使用 ANDROID_HOME 或本目录 .sdk。调试包在 android/app/build/outputs/apk/debug/。各平台 SDK 版本和提审门槛在构建前按最新控制台要求复核。

## 上架前验收

- 飞行模式首次打开无示例，不显示云登录。保存文字日记，重启和覆盖安装后确认记录保留。验证多账号及退出后提醒清理。
- 检查拒绝麦克风后仍可打字。允许后录音、播放、添加照片和视频，验证大文件、低存储和恢复失败。逐端核实系统转写的数据流，未确认前不宣称离线语音识别。
- 封存两颗胶囊。未到期时检查回声、高光、记忆、分享和备份。前后台分别验证到期提醒。iOS 与 Android 按时间去重，最多预排最近 60 个到期时间，再次打开后补排。检查系统节电造成的延迟。
- 分享心情卡到文件与聊天应用，检查收件端能打开。备份包含明文私人内容，核对导出前的风险提示。用新设备还原，检查文字、媒体和排除的胶囊。
- 在真机验证安全区、键盘、大字号、深色模式、系统返回、通知跳转和无网场景。鸿蒙需单独验证 rawfile 来源的 IndexedDB 持久化。
- 逐端实测权限、SDK 和网络行为，完成隐私政策、支持页、备案适用性判断、审核截图及内测。未完成前不提审。

[商店资料草案](STORE.md) · [苹果开发者注册](https://developer.apple.com/cn/programs/enroll/) · [苹果审核指南](https://developer.apple.com/cn/app-store/review/guidelines/) · [华为发布指引](https://developer.huawei.com/consumer/cn/doc/app/agc-help-release-overview-0000001272395372/) · [工信部 APP 备案通知](https://www.miit.gov.cn/jgsj/xgj/wjfb/art/2023/art_dd783a581c9644a4aee10afa582811db.html)
