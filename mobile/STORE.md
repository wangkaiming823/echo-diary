# 回声日记 · 中国大陆个人免费版

首发准备面向 Apple App Store 的 iPhone、iPad，以及华为应用市场的 Android 手机和 HarmonyOS 手机。先选择中国大陆，关闭未来地区自动加入。仅开通免费分发。初次上架时建议审核通过后手动发布，先逐端核对正式版本。

## 后台填报

[简体中文上架文案](listing.zh-Hans.json) 包含可复制的名称、描述、关键词、宣传语和分平台审核说明。华为两个包名已分别登记，沿用当前应用记录。Apple 标识和 SKU 为拟用值，仍需在 App Store Connect 核实。名称、发行主体、版权、备案材料及包内显示名必须一致。

| 填报项 | Apple | 华为 Android | 华为原生鸿蒙 |
| --- | --- | --- | --- |
| 名称 | 回声日记 | 回声日记 | 回声日记 |
| 当前工程版本与构建 | 1.0 (2) | 1.0 (3) | 1.0.0 (2) |
| 标识 | com.wangkaiming.echodiary | com.wangkaiming.echodiary | com.wangkaiming.echodiary.next |
| 设备 | iPhone、iPad | Android 手机 | HarmonyOS 手机 |
| 建议分类 | 生活方式 | 商务 → 笔记 | 工具 → 手账 |
| 关键文案 | 写下今天，给未来的自己留一封信 | 写下今天，寄给未来的自己 | 写下今天，寄给未来的自己 |
| 交付方式 | 签名归档，经 Xcode 上传 | 独立发布签名 APK | 发布签名 App Pack（.app） |
| 首发价格 | 免费 | 免费 | 免费 |

- [公共隐私说明](https://echo-diary-steel.vercel.app/privacy.html)、[个人信息权利](https://echo-diary-steel.vercel.app/privacy.html#rights)、[产品帮助](https://echo-diary-steel.vercel.app/support.html) 当前是测试期说明。不要直接把缺实名和服务邮箱的版本填入正式提审。
- 场景顺序为今天、回声、心情日历、时间胶囊、人生复盘。全部选用虚构素材。对照拟上架版本复核状态栏、字号、目标机型和文案。网页候选图只供排版核对。
- 苹果选简体中文为主要语言。关键词 81 字节。生成的文字材料不包含真实姓名、证件、私人号码及审核专用联系方式。注册后填写真实版权人和取得授权的年份。
- 华为两套包分开登记。按[应用创建规则](https://developer.huawei.com/consumer/cn/doc/app/agc-help-create-app-0000002247955506/)在登记前确认一致性，控制台登记后包名不可随意更换。使用 APK 时勿提交包名以 .preview 结尾的个人体验包。

## 发行人需要先完成

1. [Apple 开发者注册](https://developer.apple.com/cn/help/account/membership/enrolling-in-the-app/)使用启用双重认证的本人 Apple 账户。中国大陆个人在 Apple Developer App 核验身份、确认协议和会员年费，法定姓名将作为开发商名称公开。[Apple 会员说明](https://developer.apple.com/cn/programs/enroll/)
2. [华为账号注册](https://developer.huawei.com/consumer/cn/doc/app/hdc-registration-0000002723008096/)后选择[个人实名认证](https://developer.huawei.com/consumer/cn/doc/App/hdc-verification-introduction-0000002752607793/)，本人阅读并确认相关协议。登录[华为开发者中心](https://developer.huawei.com/consumer/cn/console)分别登记应用，按实际情况关联同一产品。
3. 准备能持续收信、可面向用户公开的客服和隐私联系方式。商店后台审核联系人使用本人可及时响应的真实姓名、电话和电子邮件。与公开客服信息分开管理，私密内容不要提交到公开代码库。
4. 确认共同开发者的贡献和授权、素材及第三方代码许可、软件权利证明。华为[应用资质要求](https://developer.huawei.com/consumer/cn/doc/80301)的个人承诺函附件本次取到的模板写着元服务。请先向[华为支持](https://developer.huawei.com/consumer/cn/support/feedback/#/ticketCard/)确认，未经核实请勿签署个人独立开发声明。

可直接向华为咨询以下内容。

> 我计划以中国大陆个人开发者身份上架免费本机日记工具「回声日记」，分别提交 Android APK 和 HarmonyOS 手机应用。资质页的个人承诺函要求填写元服务 ID。请问两个完整应用各应使用哪一份模板？有共同开发者时需补充哪些授权或版权证明？如暂未取得软件著作权证书，能否用其他材料？两包不申请互联网权限，仅离线保存日记、系统分享和本地提醒。导出的心情卡带网页版入口二维码。请同时确认单机应用的备案选项与所需证明。

## 提交审核前

1. 复核[苹果中国大陆供应要求](https://developer.apple.com/cn/help/app-store-connect/reference/app-information/app-and-compliance-information/)、[华为上架自检](https://developer.huawei.com/consumer/cn/doc/App/50170/)和[备案指引](https://developer.huawei.com/consumer/cn/doc/doccenter-submission/50130/)。离线版本可向平台核对单机适用性。若要求备案，先办理对应平台及包名的备案并使中文名称、主体、签名和平台信息一致，勿拿网站域名备案号代填应用备案。接回联网服务、模型、广告、登录或统计后重新核查。
2. 在两份公开页面中补齐发行人、服务联系渠道、反馈受理和响应安排，发布到开发者控制的站点。中国大陆网络和移动数据下逐一确认 HTTPS 直达、免登录、中文正文可读取。网址若变更，同时修改元数据和内置说明，重新构建。华为要求[网页与应用内隐私政策一致](https://developer.huawei.com/consumer/cn/doc/App/50128/)，不使用代码托管页充当隐私页。
3. 按[数据核对表](PRIVACY-DRAFT.md)和最终签名构建的实际行为填写年龄、内容权利、隐私、AI、权限和加密出口问卷。面向普通用户，无广告、付费、在线账号和公开社区。不要用网页端的功能代填，也不要将产品填写为儿童专用或医疗工具。
4. 完成[苹果](apple-release.md)、[Android](android-store.md)、[鸿蒙](harmony-release.md)三个发布流程和各自真机验收，核对实际截图。Apple 先内部分发 TestFlight，华为先用测试分发。保管本地密钥、证书与恢复材料，发布前再确认备案、联系渠道和签名指纹。
5. 登录 [App Store Connect](https://appstoreconnect.apple.com/) 与 [华为开发者中心](https://developer.huawei.com/consumer/cn/console)上传最终签名构建、审核说明和截图。后台出现审核提交记录才算已提审，待审核通过并向中国大陆发布、通过无登录商店链接验证后再宣布上线。

## 审核演示路线

1. 全新安装，阅读隐私说明。同意后在「今天」输入“下班绕了点路，刚好看见落日。”点「记下」，关闭回信，重开应用核对。
2. 在「回声 → 日记」打开原文，试写后续。在「回声 → 日历」点对应日期。在「回声」右上角搜索“落日”。
3. 切换到「回声 → 胶囊」，写入“给以后的一束光”，选择「15 秒后」确认封存。未拆前搜索应无结果。到期后点提示、拆开、重读。鸿蒙本次仅做应用内提醒。
4. 在「今天」按住麦克风录音，松手后回放。拒绝授权仍可打字。在「我的 → 备份与恢复」验证导出。请只在独立测试账号和空白设备中试验恢复或清除。
5. 点首页小云朵进入人生复盘。内容取决于实际记录。没有记录时不会把商店截图的虚构故事放进日记。

[苹果文案和支持网址要求](https://developer.apple.com/cn/help/app-store-connect/reference/app-information/platform-version-information/) · [华为中文介绍](https://developer.huawei.com/consumer/cn/doc/app/agc-help-release-app-intro-0000002313477961/) · [华为 APK 上架](https://developer.huawei.com/consumer/cn/doc/app/agc-help-releaseapkrpk-0000001106463276/)
