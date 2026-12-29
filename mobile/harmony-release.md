# 回声日记 · 原生鸿蒙上架准备

本仓库提供 DevEco 源码和离线构建检查。使用华为 Command Line Tools 6.1.1.460 验证过 API 24 的 Release 编译。发布密钥和签名文件只在发行人本机保存。源码 ZIP 不能直接安装或提交审核。

| 项目 | 当前工程 |
| --- | --- |
| 发行目标 | HarmonyOS 手机，Stage 模型，ArkTS 与 ArkWeb 本地资源 |
| 已登记包名 | `com.wangkaiming.echodiary.next`，更新沿用同一应用 |
| 版本 | 1.0.0，versionCode 1 |
| 开发基线 | DevEco Studio 6.1.1 Release，目标 API 24，兼容 API 12 起 |
| 权限 | 仅在录音时申请麦克风，文件通过系统选择器授权 |
| 数据 | 日记、附件和草稿在本机。无网络权限，无广告、遥测和后台通知服务 |

## 打开工程

已拿到独立工程 ZIP 的同学，解压后用华为官方 [DevEco Studio](https://developer.huawei.com/consumer/cn/deveco-studio/) 打开含 `AppScope` 和 `build-profile.json5` 的目录，等待同步完成。工程含已打包页面，可直接在 IDE 中选择手机模拟器测试。不要用 Beta 版构建上架包。[版本与 SDK 兼容表](https://developer.huawei.com/consumer/cn/doc/harmonyos-releases/deveco-studio-new-features-611)

从 Git 仓库重新构建时，在 `mobile` 下使用 Node 24，先生成与本次提交一致的离线页面。命令行编译还需从[华为下载中心](https://developer.huawei.com/consumer/cn/download/command-line-tools-for-hmos)获取、核验官方 Command Line Tools，将 `bin` 加入 PATH。[官方命令行构建指引](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/ide-command-line-building-app/)

```sh
npm ci
npm run stage
node harmony-release.mjs check
node harmony-release.mjs source "$HOME/Downloads/EchoDiary-HarmonyOS-source.zip"
node harmony-release.mjs build "$HOME/Downloads/EchoDiary-HarmonyOS-unsigned.app"
```

检查模式只测配置、离线入口和模拟系统接口的桥接行为。源码导出按文件清单复制，排除签名配置、本机环境和私密文件。构建模式在临时目录依次运行 `ohpm install --all` 和 `hvigorw assembleApp --mode project -p product=default -p buildMode=release --no-daemon`，校验未签名 APP 包中的 HAP。缺工具、构建失败或目的文件重名都会停止，不会将 ZIP 改名成 APP。

## 关联应用与签名

1. 完成本人或组织的华为开发者认证，在[开发者中心](https://developer.huawei.com/consumer/cn/console)创建或关联原生鸿蒙手机应用。核对主体、应用名、资质、投放地区和包名。遵循[华为包名规则](https://developer.huawei.com/consumer/cn/doc/App/agc-help-create-app-0000002247955506/)，原生鸿蒙与 Android 应用分用独立标识，先确认再登记。
2. 在 DevEco 中用调试签名完成真机测试。准备上架时选择 Release，按实际安装的 DevEco Studio 版本走对应的[官方签名发布流程](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/ide-publish-app/)。
   - 使用 26.0.0 及以上的正式版工具时，选 Build → Build Hap(s)/APP(s) → Build APP(s)。从 Build → Upload Product 登录并关联目标应用。可先选 Testing Only 内测，再在正式发布时选 AppGallery Connect。按主体选择自动管理的云证书或手动签名，上传前复核目标应用。
   - 使用 6.1.1 等 26.0.0 以下工具时，选 Build → Generate Key and CSR，在仓库外生成并备份私钥库和证书请求。向开发者中心提交 CSR，[申请发布证书](https://developer.huawei.com/consumer/cn/doc/app/agc-help-add-releasecert-0000001946273961/)和匹配该包名的发布 Profile。在本地独立工程的 Signing Configs 配置 .p12、.cer 和 .p7b，使用 Build APP(s) 生成发布签名包。
3. 发布身份、密钥库与口令由发行人保存，不要提交进 Git 或通过聊天转发。更新版本须保持签名身份及包名，递增 versionCode。完成隐私政策、联系人、真实截图、备案和区域资质等控制台要求后提交审核。

### 校验本地签名的 App Pack

使用同一发布证书和 Profile 对最终 .app 签名。在空目录用 SDK 的 `hap-sign-tool.jar verify-app` 导出证书链和 Profile，核对发布证书的指纹、包名、应用 ID 和有效期。检查 `pack.info` 与 HAP 中的 `module.json`，确认版本、手机设备、release 构建类型和实际权限。只在发行人本机处理签名材料，避免在命令行或构建日志中暴露口令。

[华为签名说明](https://developer.huawei.com/consumer/cn/doc/harmonyos-faqs/appgallery-kit-faq-0005/)说明市场验证外层 .app 签名后会重新签署 HAP。真机调试另走调试签名或市场内部测试，不能在手机上直接打开 .app。

## 真机验收

- 飞行模式冷启动，检查隐私页、同意后离线记录、草稿恢复和撤回。保存文字、照片、录音并重启，覆盖安装后核对数据。保持 `resource://rawfile/index.html` 的本地来源稳定，重点检查 ArkWeb 的 IndexedDB、localStorage、媒体和安全上下文。
- 先拒绝麦克风再打字，之后从系统设置重新允许并录音、回放。通过系统选择器添加图片、视频，取消选取时不丢正文。验证键盘、安全区、大字号、系统返回和冷启动。
- 封存一颗短期胶囊，未拆时搜索、备份和记忆不出现原文。到期后重新打开应用，从「回声」点开并回信。鸿蒙首版只做应用内提示。[华为代理提醒](https://developer.huawei.com/consumer/cn/doc/harmonyOS-guides/agent-powered-reminder/)在手机上有额外权益要求，本工程未申请该权限。
- 从「我的 → 备份与恢复」将备份写入系统选择的位置，在空白测试账号验证图片、文字和后续关系。备份为明文，不含未拆胶囊与草稿。实测多份备份、超大附件、存储不足和选择器取消。
- 分享两张卡片，确认接收端可以读取各自的图片。每次启动和分享时清理超过一小时的图片缓存，并清理旧版缓存 mood.png。清空本机数据时，日记、草稿、附件等本机数据和本应用生成的分享缓存会一并删除。用户选定位置的备份、系统备份和接收方副本需自行管理。
- 根据[华为应用市场审核指南](https://developer.huawei.com/consumer/cn/doc/App/50104/)复核文案与实机功能。不要把 Web 版的云端 AI、广告、后台提醒写入本包功能介绍。
