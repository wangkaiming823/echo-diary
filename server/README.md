# 运行回声日记服务

在仓库根目录使用 Node.js 24 或更高版本运行以下命令。页面和 API 使用同一个地址。服务依赖 Node.js 内置的 SQLite、加密和 HTTP 模块。

```sh
node server/main.js
```

打开 <http://localhost:8000>，使用「我的」里的云账号入口注册。用相同账号在另一个浏览器登录即可查看已保存的记录。账号名称为 2 至 48 个字符，密码为 10 至 128 个字符。浏览器本地的记录可以用备份功能迁入账号。

```sh
npm --prefix server test
```

测试覆盖账号隔离、同一账号多会话、服务器时间到期、封存内容无法从备份读取、编辑冲突、备份恢复和后台推送队列。测试使用临时数据库。

## 自托管

服务应持续运行。单实例以 SQLite 保存数据。默认数据库位于 `server/data/echo.sqlite`。发布时将数据目录挂到持久卷，给代理配置 HTTPS 并转发到应用端口。

```sh
docker build -f server/Dockerfile -t echo-diary .
docker volume create echo-diary-data
docker run --name echo-diary --restart unless-stopped \
  --env PUBLIC_ORIGIN=https://diary.example.org \
  -v echo-diary-data:/data -p 127.0.0.1:8000:8000 echo-diary
```

用实际域名替换示例域名。手动部署时设置 `NODE_ENV=production`、`PUBLIC_ORIGIN` 和 `DATABASE_PATH`。需要从容器网络访问时将 `HOST` 设为 `0.0.0.0`。反向代理应允许最多 80 MiB 的备份恢复请求。注册和 AI 调用的速率限制作用于单个进程。

生产会话使用带有 HttpOnly、Secure 和 SameSite 的 cookie，服务端只保存令牌摘要。密码使用独立盐和 scrypt。胶囊依据服务器时间返回内容。封存期间设备只能获取外观、日期和状态。

## 备份

用户备份可在两台设备上导入。它包含已经打开的日记、原始附件和回应，并通过 `excludedLocked` 标出尚未到期的胶囊数。导入跳过已有编号，整批校验成功后保存。一个云账号的存储上限为 64 MiB 编码后数据，单条记录最多包含 12 个附件，原始附件合计最多 16 MiB。

管理员如需完整备份，包括仍然封存的内容，可以使用 SQLite 的在线备份命令，或停止服务后复制整个数据目录。数据库备份含私人日记与认证数据，应限制访问。迁移时保留整个目录和推送密钥。

## 浏览器关闭后的到期提醒

服务每十秒检查到期胶囊，按设备合并通知。推送只触发通用的到期提醒，用户打开应用后通过登录会话读取日记。停止服务后，队列会在下次启动时继续投递尚未查看的到期提醒。服务端持久记录成功投递的通知，临时失败会延迟重试。

为自己的部署生成一把 P-256 私钥，存入部署平台的 Secrets；下一次部署继续使用同一把密钥。在容器外可以用以下命令启动带推送的服务。

```sh
umask 077
mkdir -p server/data
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server/data/vapid.pem
VAPID_PRIVATE_KEY="$(cat server/data/vapid.pem)" \
  VAPID_SUBJECT="mailto:owner@example.org" node server/main.js
```

将联系邮箱换成自己的。环境变量支持 PEM 的真实换行或反斜线 n。浏览器需授权通知并订阅，正式站点需使用 HTTPS。当前支持 Apple、Mozilla、FCM 和 Windows 的浏览器推送端点。最终到达时间由设备网络、系统设置和推送服务决定。

## 可选的 AI 摘要与转写

服务端设置 `OPENAI_API_KEY` 后，已登录用户可以调用 `/api/ai/summary` 与 `/api/ai/transcribe`。调用时对应日记文字或音频会发送给 OpenAI。可用 `SUMMARY_MODEL` 与 `TRANSCRIBE_MODEL` 更换模型，默认分别使用 `gpt-4o-mini` 和 `whisper-1`。密钥只在服务进程中读取。每个账号每十五分钟最多调用 12 次，单实例同时段总计最多 120 次。参考[音频转写 API](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create)和[文本生成 API](https://platform.openai.com/docs/api-reference/chat/create)。

## 日记整理路由

在 `server/enrich.js` 中，将 `enrichmentProvider` 设为异步函数 `(content, { instructions, signal, env }) => result`。Node 和 Sites Worker 都使用这个入口。用 `env` 读取服务端密钥，把 `instructions` 与日记正文作为单独的系统和用户消息，一次调用模型得到以下结构，并把 `signal` 传给模型请求。接口会检查引文、标题和主题，并在 5 秒时取消等待。默认适配器为 `null`，已有的摘要和转写密钥不会启用日记整理。

登录并开启云端整理后，前端向同源 `POST /api/ai/enrich` 发送 `{"content":"今天夜跑。今天一点都不开心。"}`。成功响应示例如下。

```json
{
  "fields": [
    ["记下的事", ["今天夜跑。"]],
    ["当时的感受", ["今天一点都不开心。"]]
  ],
  "themes": ["跑步"],
  "summary": "今天夜跑"
}
```

`GET /api/session` 返回的 `enrichEnabled` 表示是否已配置适配器。接口在适配器缺失时返回 503，模型失败或返回不合约定的结果时返回 502，超时返回 504。客户端保留本地整理结果。
