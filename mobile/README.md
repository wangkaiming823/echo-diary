# 回声日记 · 安装版

首发面向中国大陆的个人免费版。华为 Android 已登记 `com.wangkaiming.echodiary`，HarmonyOS 已登记 `com.wangkaiming.echodiary.next`。iOS 拟用 `com.wangkaiming.echodiary`，待在 Apple 开发者后台核实。正式版按本机模式运行，不接入网页端的转写、模型或参与统计。现有商业化方案仅供历史查阅。

[上架清单与演示路线](STORE.md) · [商店文案](listing.zh-Hans.json) · [隐私核对](PRIVACY-DRAFT.md) · [iOS](apple-release.md) · [华为 Android](android-store.md) · [原生鸿蒙](harmony-release.md) · [截图](store-shots/README.md)

## 从干净仓库准备

在 mobile 目录使用 Node 24。使用本地 Chrome 测试时需要相邻的 qa 依赖。以下命令不提交审核或上传证书。

```sh
npm ci
npm --prefix ../qa ci --ignore-scripts
npm run sync
npm test
node --test android-store.test.mjs harmony-release.test.mjs erase.test.mjs privacy.test.mjs
node harmony-release.mjs check
node store-materials.mjs check
```

每次改动 dist、政策正文或原生桥后重新同步。`stage.mjs` 只拷贝列入清单的资源，生成两套相同隐私正文的本机页面。`unsigned-build.sh` 在配有对应 SDK 的 macOS 或 Linux 环境构建未签名包。GitHub Actions 的 Unsigned mobile builds 支持手动运行，使用临时托管机器，只有仓库读取权限。产物保留三天，须在到期前下载并核对校验和。截图脚本仅往测试副本放入虚构记录，截图若失败不会把构建冒充成已验收。

```sh
OUT="$(mktemp -d)"
node store-materials.mjs export "$OUT/metadata"
node harmony-release.mjs source "$OUT/EchoDiary-HarmonyOS-source.zip"
node harmony-verify.mjs "$OUT/EchoDiary-HarmonyOS-source.zip"
```

保护好签名身份、密钥和口令。不要将其提交到仓库，也不要将其交给使用合作者代码的构建任务。

## 上架前验收

- 飞行模式首次打开无示例，不显示云登录。保存文字日记，重启和覆盖安装后确认记录保留。验证多账号及退出后提醒清理。
- 检查拒绝麦克风后仍可打字。允许后录音、播放、添加照片和视频，验证大文件、低存储和恢复失败。安装版只提供本机录音，验证不会创建浏览器语音识别实例。
- 封存两颗胶囊。未到期时检查回声中的日记、日历和搜索，再检查记忆、分享和备份。前后台分别验证到期提醒。iOS 与 Android 按时间去重，最多预排最近 60 个到期时间，再次打开后补排。检查系统节电造成的延迟。
- 分享心情卡到文件与聊天应用，检查收件端能打开。备份包含明文私人内容，核对导出前的风险提示。用新设备还原，检查文字、媒体和排除的胶囊。
- 在真机验证安全区、键盘、大字号、深色模式、系统返回、通知跳转和无网场景。鸿蒙需单独验证 rawfile 来源的 IndexedDB 持久化。
- 逐端实测权限、SDK 和网络行为，完成隐私政策、支持页、备案适用性判断、审核截图及内测。未完成前不提审。

[商店资料草案](STORE.md) · [苹果开发者注册](https://developer.apple.com/cn/programs/enroll/) · [苹果审核指南](https://developer.apple.com/cn/app-store/review/guidelines/) · [华为发布指引](https://developer.huawei.com/consumer/cn/doc/app/agc-help-release-overview-0000001272395372/) · [工信部 APP 备案通知](https://www.miit.gov.cn/jgsj/xgj/wjfb/art/2023/art_dd783a581c9644a4aee10afa582811db.html)

## 安卓个人体验版

使用独立标识 com.wangkaiming.echodiary.preview。Android 8 及以上，建议更新系统 WebView。此包使用独立 Java Activity 和本地 ArkWeb 同款页面资源，正式版继续使用 Capacitor。没有网络权限，无云账号，不导入虚构日记。卸载前请备份。体验版与正式版无法直接覆盖安装迁移数据。

在 mobile 下运行 ./preview/build.sh。构建需要 JDK 21、zip、openssl，并将以下工具放在本机 .sdk/preview 目录。密钥和密码只保留在该目录，切勿提交。首次运行生成本地测试密钥，再次运行复用它。

- android.jar 来自 AOSP prebuilts/sdk 的 35/public
- aapt2 来自 Google Maven 的 com.android.tools.build:aapt2:8.7.3-12006047:osx
- r8.jar 来自 com.android.tools:r8:8.7.18
- apksig.jar 来自 com.android.tools.build:apksig:8.7.3

生成 .sdk/preview/EchoDiary-preview.apk 后检查 v2、v3 签名和 ZIP 完整性。体验包和鸿蒙工程共用 device.js。体验包预排最近 20 个不同到期时间，鸿蒙版使用应用内提醒。Android 预览提醒受节电策略影响，设备重启后需要重新打开应用刷新。可保留录音、手动输入。备份走系统文件选择，心情卡走系统分享。

有旧版体验包时，下面两项检查只读取安装包，使用临时空白浏览器容器与静音音频，不访问设备里的个人日记。

```sh
java -cp .sdk/preview/apksig.jar preview/VerifyUpdate.java "$OLD_APK" .sdk/preview/EchoDiary-preview.apk
node preview/upgrade.mjs "$OLD_APK" .sdk/preview/EchoDiary-preview.apk
```

## 小云朵验收

1. 写下「明天第一次上台，小满会在第一排」，次日打开「今天」，检查原文回访和回看入口。接着写「第一句果然唱错了，小满在台下接住第二句」，确认当天停止追问。
2. 进入「人生复盘」对照两次原话。切换时间范围，点小满的名字，对照最早和最近的一篇。回到全部故事，确认原来的关联没有改变。
3. 点小云朵检查「不再追问」「忘记这件事」和按日期恢复，关闭「记住我写过的人和事」再重开，检查原文仍在。所有时间胶囊均不参与记忆。
4. Android 个人体验包保持离线，不提供云端生成或网页推送。逐次确认的云端 AI 请用[公开网页版](https://echo-diary-steel.vercel.app/?tab=story)体验。
