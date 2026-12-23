<div align="center">

# ZMAIL - 24小时匿名临时邮箱服务

<p>
  <a href="./README.md">Tiếng Việt</a> | <a href="./README.en.md">English</a> | <strong>简体中文</strong>
</p>

<img src="frontend/public/favicon.svg" alt="ZMAIL Logo" width="110" height="110" />

<h3>基于 Cloudflare 构建的安全、轻量、即用即走的临时邮箱服务</h3>

<p>
  <a href="#功能特点"><strong>功能特点</strong></a> •
  <a href="#快速部署"><strong>快速部署</strong></a> •
  <a href="#本地开发"><strong>本地开发</strong></a> •
  <a href="#技术栈"><strong>技术栈</strong></a> •
  <a href="#致谢"><strong>致谢</strong></a>
</p>

<p>
  <a href="https://github.com/blackcatxhan/zmail">
    <img src="https://img.shields.io/github/stars/blackcatxhan/zmail?style=social" alt="GitHub Stars" />
  </a>
  <a href="https://github.com/blackcatxhan/zmail/issues">
    <img src="https://img.shields.io/github/issues/blackcatxhan/zmail" alt="GitHub Issues" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" />
  </a>
</p>

</div>

---

## 功能特点

- **多语言支持（默认越南语）**：完整支持越南语、英语和简体中文，自动记住用户语言偏好。
- **灵活的邮箱管理**：
  - 无需注册，即时创建随机或自定义临时邮箱。
  - 支持无缝重新打开未过期的现有邮箱，并支持直达链接（`/m/<地址>`）。
  - **最近使用的邮箱**：浏览器本地保存最多 10 个有效邮箱，一键切换。
  - **延长有效期 +24 小时**与实时剩余时间倒计时。
- **安全与多用户防护**：
  - 可选为单个邮箱设置 **PIN / 密码保护**（SHA-256 加盐哈希）及**防暴力破解限流**（10 分钟内最多失败 8 次）。
  - 基于 Cloudflare D1 的 **IP 速率限制**。
  - HTML 邮件使用沙箱 `iframe` 隔离渲染，防止 XSS。
- **高效收信与通知**：
  - **一键识别并复制 OTP / 验证码**。
  - **多邮箱转发**（最多 5 个目标邮箱）及 **Webhook 通知**（支持 Discord、Telegram 与自定义 JSON）。
  - **实时提醒**：标签页未读角标、提示音开关与**桌面推送通知**。
  - **收件箱搜索**、**HTML / 纯文本切换**、复制内容、下载 **`.eml`**、附件预览与下载、**二维码**分享、**深色模式**及**快捷键**（`R`、`C`、`N`、`/`、`Esc`、`?`）。

---

## 快速部署

ZMAIL 由 **前端**（Cloudflare Pages）与 **后端 Worker**（Cloudflare Workers + D1 + Email Routing）两部分组成。

### 1. 部署后端到 Cloudflare Workers

1. 打开 [Cloudflare Workers](https://dash.cloudflare.com/?to=/:account/workers/new) 并连接您的 GitHub 仓库。
2. 构建配置：
   - 根目录（Root directory）：`worker`
   - 部署命令（Deploy command）：`yarn deploy`（或 `npx wrangler deploy`）
3. 创建 **D1 数据库**（如 `temp-mail`），绑定变量名为 **`DB`**，并更新 `worker/wrangler.toml` 中的 `database_id`。
4. 在 Cloudflare 控制台配置 **Email Routing**，将域名邮件路由到您的 Worker。
5. *（可选）* 如需通过 Resend API 作为邮件转发备选方案，可配置环境变量 `RESEND_API_KEY` 与 `RESEND_FROM`。

### 2. 部署前端到 Cloudflare Pages

1. 打开 [Cloudflare Pages](https://dash.cloudflare.com/?to=/:account/pages/new/import-git) 并导入此仓库。
2. 构建配置：
   - 根目录（Root directory）：`frontend`
   - 构建命令（Build command）：`npm run build`（或 `yarn build`）
   - 输出目录（Output directory）：`dist`
3. 环境变量：
   - `VITE_API_BASE_URL`：您的 Worker API 基础地址（例如 `https://api.example.com`）
   - `VITE_EMAIL_DOMAIN`：您的邮箱域名（例如 `example.com`）
4. 保存并部署。

---

## 本地开发

### 前端

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

### Worker

```bash
cd worker
npm install
npm run dev
```

类型检查与构建验证：

```bash
# Worker 类型检查
cd worker && npm run check

# 前端生产构建
cd frontend && npm run build
```

---

## 技术栈

- **前端**：React 18、TypeScript、Vite、Tailwind CSS、React Router、i18next、qrcode
- **后端**：Cloudflare Workers、Hono、Cloudflare D1、Cloudflare Email Workers、postal-mime

---

## 贡献与反馈

欢迎通过 [GitHub Issues](https://github.com/blackcatxhan/zmail/issues) 提交建议、反馈问题或发起 Pull Request。

---

## 致谢

- 本仓库由 **[blackcatxhan](https://github.com/blackcatxhan)** 持续开发与维护。
- 基于初始贡献者 **[zaunist](https://github.com/zaunist)** 的早期基础版本扩展而来。

## 许可证

采用 [MIT License](./LICENSE) 开源许可。
