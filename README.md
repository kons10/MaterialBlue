***Be static, and be beautiful.***

[English] | [日本語](README-ja.md)

# MaterialBlue

A static Bluesky client built with [Hugo](https://gohugo.io/) and [Material Web](https://github.com/material-components/material-web).

## Features

- **Login** — Sign in with your Bluesky handle, app password, and PDS
- **Timeline** — View your home timeline and threads
- **Post** — Create posts with optional image attachments
- **Notifications** — Check and manage notifications
- **Responsive UI** — Designed with Material Design 3 components for desktop and mobile

## Tech Stack

| Layer | Technology |
|---|---|
| Static site generator | [Hugo](https://gohugo.io/) v0.140.0+ (extended) |
| UI components | [@material/web](https://github.com/material-components/material-web) (via `esm.sh`) |
| Bluesky / AT Protocol | Official and community SDKs (via `esm.sh`) |
| Fonts & icons | Google Fonts — Roboto / Google Sans, Material Symbols Outlined |

> Exact package versions and imports are defined in `layouts/_default/baseof.html` (`importmap`).

## Getting Started

### Prerequisites

- Hugo extended v0.140.0 or later

### Local development

```bash
git clone https://github.com/kons10/materialblue.git
cd materialblue
hugo server
```

Open `http://localhost:1313` in your browser.

### Build

```bash
hugo
```

The static output is generated in `public/`.

## Deployment

Designed for static hosting such as GitHub Pages, Cloudflare Pages, or Netlify.

Set `baseURL` in `hugo.yaml` to match your site URL:

```yaml
baseURL: 'https://example.com/'
```

This application must be hosted at the domain root (`/`) to work properly.

## Usage

1. Open the app in your browser
2. Enter your **handle** (e.g. `user.bsky.social`), **app password**, and **PDS**
   - You can issue app passwords in **Bluesky Settings → Privacy and Security → App Passwords**
3. Sign in to load your timeline

> **Privacy:** Your credentials are sent only to your chosen PDS. Session state is stored locally in your browser.

## Documentation

- Engineering guidelines: [AGENTS.md](AGENTS.md)
- Design notes & roadmaps: `.docs/`

## License

Licensed under the [Apache License 2.0](LICENSE).
