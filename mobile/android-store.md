# 回声日记 · 华为应用市场 Android 包

此路径打包 Capacitor Android，目标包名为 `com.wangkaiming.echodiary`。开发者需先在 AppGallery Connect 确认包名可用、应用归属和签名方案。原生鸿蒙另交 APP 文件。体验版的包名以 `.preview` 结尾，两者数据隔离。要带走体验版里的记录，请先备份，未到期和未拆的胶囊不能随备份迁移。

## 构建和验包

在 `mobile` 目录使用 Node 24、JDK 21、Android SDK Platform 36 和 Build Tools 35.0.0。将 `ANDROID_HOME` 指向已有的 SDK。需要先安装时可参考 [Android SDK 管理工具](https://developer.android.com/tools/sdkmanager)，由有权接受许可的成员处理条款。

```sh
npm ci
npm run sync
./android-release.sh
```

输出为 `android/app/build/outputs/apk/release/app-release-unsigned.apk`。此文件不能直接安装或提交审核。脚本检查包名、合并权限、启动页面、原生插件、离线标记、网页资源与构建目录的一致性、备份限制、APK 对齐和签名状态。仅检查源配置可运行 `node --test android-store.test.mjs`。

## 由发布负责人签名

先在干净的构建环境完成上一步。签名机应使用同一源码和相同的 `www` 资源。将未签名文件放到上述位置，核对 SHA-256。保管正式密钥的人在本地输入以下两项，密钥文件放在仓库外，签名过程会提示输入密码。

```sh
export ECHO_ANDROID_KEYSTORE="/正式密钥的绝对路径"
export ECHO_ANDROID_ALIAS="正式别名"
./android-sign.sh
```

正式别名和密钥必须对应发行主体。禁止上传密钥、把密码写入代码或复用体验版密钥。已登记证书时先设置 `ECHO_ANDROID_CERT_SHA256` 为登记的证书指纹，脚本会检查是否相同。内部签名环境可通过密钥管理系统注入 `ECHO_ANDROID_STORE_PASSWORD` 和 `ECHO_ANDROID_KEY_PASSWORD`，切勿交给分支构建任务。

脚本使用 [apksigner](https://developer.android.com/tools/apksigner) 在本机签名并验证，输出同目录的 `app-release-signed.apk`。不上传任何文件。重新构建前将已签名包归档到受控位置。包文件 SHA-256 和签名证书 SHA-256 用途不同，在平台登记证书时使用后者。

## 提审前真机检查

- 使用无 GMS 的华为 Android 手机，飞行模式下首次启动。检查「今天」「回声」「我的」，写完强制退出再打开，确保可以读回。
- 拒绝麦克风后仍能写字。允许后录音、回放。用系统选择器添加图片、视频和语音，再导出卡片和备份到另一应用，确认文件可打开，在空白本机账号中恢复。
- 拒绝通知后依然可在「回声」查看到期提示。允许后验证后台、设备重启和账户切换。普通本地提醒可能受省电策略延迟，15 秒演示以应用内为准。
- 检查权限列表。麦克风和音频设置用于录音，通知、开机接收和唤醒用于本机提醒。发行 APK 不需要联网、相机、广泛存储读取或精确闹钟权限。通过系统选择器读取文件，导出仅向接收应用授权缓存中的指定文件。系统自动备份和迁移的排除配置详见 [Android 备份说明](https://developer.android.com/identity/data/autobackup)。

## 旧版 WebView 启动回归

华为云测的通过状态只说明自动化检查通过。还应抽查启动截图，确认首次安装能显示隐私说明，同意后出现「今天」，重启后可以查看刚才的记录。若只看到背景色，即使报告显示通过也应暂停送审。

安装版构建会转译脚本并在隐私页面前加载离线兼容代码。兼容代码只提供运行时 API，不读取日记或请求权限。若启动脚本没有执行，应看到重新打开及更新系统组件的提示，不要清除数据或卸载。按仓库说明安装 QA 依赖，在 mobile 目录运行 `npm run stage` 和 `node --test privacy.test.mjs`，可复测新旧 API、拒绝、撤回、数据清空和启动失败后的恢复。
