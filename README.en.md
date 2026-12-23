<div align="center">

# ZMAIL - 24h Anonymous Temporary Email Service

<p>
  <a href="./README.md">Tiếng Việt</a> | <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<img src="frontend/public/favicon.svg" alt="ZMAIL Logo" width="110" height="110" />

<h3>Secure, fast, privacy-first disposable email service powered by Cloudflare</h3>

<p>
  <a href="#features"><strong>Features</strong></a> •
  <a href="#quick-deployment"><strong>Deployment</strong></a> •
  <a href="#local-development"><strong>Local Development</strong></a> •
  <a href="#tech-stack"><strong>Tech Stack</strong></a> •
  <a href="#acknowledgments"><strong>Acknowledgments</strong></a>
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

## Features

- **Multi-language (Vietnamese default)**: Full Vietnamese, English, and Simplified Chinese translations with persistent user preference.
- **Flexible Mailbox Management**:
  - Instant random or custom mailbox creation without registration.
  - Seamlessly reopen active existing mailboxes and share direct access links (`/m/<address>`).
  - **Recent Mailboxes**: Browser history of up to 10 active mailboxes for 1-click switching.
  - **Extend +24h** with live countdown timer.
- **Security & Multi-user Protection**:
  - Optional per-mailbox **PIN / password lock** (SHA-256 salted hash) with **brute-force rate limiting** (8 failed attempts / 10 minutes).
  - **IP-based Rate Limiting** backed by Cloudflare D1.
  - Sandboxed `iframe` rendering for untrusted HTML emails to prevent XSS.
- **Productivity & Notifications**:
  - **1-click OTP / verification code detection** directly in the inbox and email view.
  - **Multi-email forwarding** (up to 5 destination addresses) and **Webhook notifications** (Discord, Telegram, custom JSON).
  - **Real-time alerts**: Unread count in browser tab title, chime sound toggle, and **Desktop Notifications**.
  - **Inbox search**, **HTML / Plain Text** toggle, copy content, **`.eml` download**, inline attachment preview, **QR Code** sharing, **Dark Mode**, and **Keyboard Shortcuts** (`R`, `C`, `N`, `/`, `Esc`, `?`).

---

## Quick Deployment

ZMAIL consists of two independent services: **Frontend** (Cloudflare Pages) and **Worker Backend** (Cloudflare Workers + D1 + Email Routing).

### 1. Deploy Backend to Cloudflare Workers

1. Open [Cloudflare Workers](https://dash.cloudflare.com/?to=/:account/workers/new) and connect your GitHub repository.
2. Build settings:
   - Root directory: `worker`
   - Deploy command: `yarn deploy` (or `npx wrangler deploy`)
3. Create a **D1 Database** (e.g., `temp-mail`) and bind it with the variable name **`DB`**. Update `database_id` in `worker/wrangler.toml`.
4. Configure **Email Routing** in the Cloudflare Dashboard to route incoming domain emails to your Worker.
5. *(Optional)* Add `RESEND_API_KEY` and `RESEND_FROM` secrets to enable Resend API forwarding fallback.

### 2. Deploy Frontend to Cloudflare Pages

1. Open [Cloudflare Pages](https://dash.cloudflare.com/?to=/:account/pages/new/import-git) and import this repository.
2. Build settings:
   - Root directory: `frontend`
   - Build command: `npm run build` (or `yarn build`)
   - Output directory: `dist`
3. Environment variables:
   - `VITE_API_BASE_URL`: Your Worker API base URL (e.g., `https://api.example.com`)
   - `VITE_EMAIL_DOMAIN`: Your email domain (e.g., `example.com`)
4. Save and deploy.

---

## Local Development

### Frontend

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

Type-check & build verification:

```bash
# Type-check worker
cd worker && npm run check

# Production build for frontend
cd frontend && npm run build
```

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router, i18next, qrcode
- **Backend**: Cloudflare Workers, Hono, Cloudflare D1, Cloudflare Email Workers, postal-mime

---

## Contributing

Bug reports, feature suggestions, and Pull Requests are welcome via [GitHub Issues](https://github.com/blackcatxhan/zmail/issues).

---

## Acknowledgments

- Actively developed and maintained by **[blackcatxhan](https://github.com/blackcatxhan)**.
- Built upon the initial foundation by the original contributor **[zaunist](https://github.com/zaunist)**.

## License

Released under the [MIT License](./LICENSE).
