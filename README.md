# Kasumi Web

Kasumi Web is a self-hosted cloud-gaming lounge built with React, Vite, TypeScript, Scramjet, and Wisp. It provides a dark service hub for GeForce NOW, Xbox Cloud Gaming, and a configurable Moonlight Web/Sunshine endpoint, with a persistent shelf and in-stream controls.

## Requirements

- Node.js 22 or newer and npm
- HTTPS for remote deployments (service workers do not work on insecure origins); `localhost` is treated as secure for local development

## Run locally

```sh
npm install
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`). The Vite development server forwards `/wisp/` WebSocket requests to the Wisp backend on port 3000.

Build and run the production server:

```sh
npm run build
npm start
```

The app and Wisp WebSocket endpoint are served together at `http://localhost:3000`. Check `http://localhost:3000/api/health` for the server health response. To use a different backend port, set `PORT` before starting it.

### Wisp destination access

Kasumi restricts Wisp destinations by default to these host suffixes:

```text
geforcenow.com,nvidia.com,xbox.com,xboxlive.com,xcloud.com
```

Add any provider CDN or Moonlight Web host suffixes that your deployment needs with `WISP_ALLOWED_HOSTS`, as a comma-separated list. Each entry matches that hostname and its subdomains. Restrict this list to destinations you trust; Wisp is a network proxy and should not be exposed as an unrestricted public relay.

Private-address access and direct IP destinations are disabled by default. For a trusted LAN/Tailscale setup, explicitly configure the exact host/IP in `WISP_ALLOWED_HOSTS` and enable only what is needed:

```sh
WISP_ALLOWED_HOSTS=geforcenow.com,nvidia.com,xbox.com,xboxlive.com,xcloud.com,100.64.10.20 \
WISP_ALLOW_PRIVATE_IPS=true \
WISP_ALLOW_DIRECT_IPS=true \
npm start
```

Loopback destinations remain disabled. Do not enable private/direct IP access on an internet-facing instance unless you understand and accept the SSRF/network-access implications. The Moonlight Web host and port are configurable under **Settings**; configure them to point to a browser-accessible Moonlight Web client or gateway reachable from the Kasumi server.

## Docker deployment

```sh
docker compose up --build -d
```

The site listens on port 3000 by default. Set `PORT` in the environment or a Compose `.env` file to change the host-side published port. To add trusted destinations or enable a private host, use Compose environment variables:

```dotenv
PORT=8080
WISP_ALLOWED_HOSTS=geforcenow.com,nvidia.com,xbox.com,xboxlive.com,xcloud.com,100.64.10.20
WISP_ALLOW_PRIVATE_IPS=true
WISP_ALLOW_DIRECT_IPS=true
```

Then open `http://localhost:8080` (or put it behind HTTPS for remote access).

## GitHub Pages (static frontend)

The GitHub Actions workflow at `.github/workflows/deploy.yml` builds and uploads the root `dist/` folder. For project Pages, Vite reads `GITHUB_REPOSITORY` and builds with the repository subdirectory base (for example, `/kasumi-web/`). Enable **Settings → Pages → GitHub Actions** in the repository to publish it.

GitHub Pages hosts only the static UI; it does not run the Wisp backend. Deploy Kasumi's Node server separately on an HTTPS host, then set the server's `wss://…/wisp/` endpoint in the UI under **Settings → Wisp server**. That URL is saved in this browser. The Pages UI cannot proxy a stream until it can reach a Wisp server, and the server's hostname allowlist still applies.

## Reverse proxy

Terminate TLS at Nginx or Caddy and forward regular HTTP and WebSocket traffic to the same Kasumi port. COOP/COEP headers are set by Kasumi and should be preserved by the reverse proxy.

### Nginx

```nginx
server {
    listen 443 ssl http2;
    server_name games.example.com;

    # Configure ssl_certificate and ssl_certificate_key here.

    location /wisp/ {
        proxy_pass http://127.0.0.1:3000/wisp/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

### Caddy

```caddyfile
games.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Caddy handles WebSocket upgrades through `reverse_proxy` automatically.

## Features and storage

- Scramjet 2.x and its controller, service worker, and WASM are copied into the production bundle by Vite. Libcurl is the primary Wisp transport; Epoxy is used as the fallback. The Epoxy WASM is copied beside the generated frontend bundle.
- The server uses Wisp at `/wisp/`, with hostname restrictions enabled by default.
- Favorites, custom game launch URLs, recent play timestamps, display presets, provider selection, controller preferences, and the local sign-in indicator are saved in browser `localStorage`. Scramjet's controller persists proxy cookies in its own IndexedDB database.
- The HUD reports Wisp WebSocket handshake latency/jitter, active transport, controller detection, and FPS when the proxied page exposes a readable video element. Browser APIs do not allow a normal web page to create a real virtual gamepad; touch controls therefore forward keyboard/pointer events and may not work with games that require trusted native controller input.
- Account sign-in opens the provider portal inside the Scramjet frame. The user confirms completion with **I’m signed in**; there is no provider-neutral, reliable way to inspect authentication state. Providers may block embedded sign-in or streaming.

## Troubleshooting

- **Service worker does not control the page:** open the app on `localhost` or a valid HTTPS origin, check that `/controller.sw.js` returns JavaScript, and reload after its first registration.
- **WASM or MIME errors:** rebuild with `npm run build`; check `/scramjet/scramjet.wasm` has `Content-Type: application/wasm`, and verify that `/assets/epoxy.wasm` is present.
- **Wisp does not connect:** verify WebSocket upgrades reach `/wisp/`, check `/api/health`, use `wss://` behind TLS, and confirm the provider host is included in `WISP_ALLOWED_HOSTS`.
- **Moonlight host is unreachable:** the host must be reachable from the server/container, not only from the browser. Confirm firewall routes, add the exact host to `WISP_ALLOWED_HOSTS`, and selectively enable private/direct IP access if required.
- **Blank/blocked stream or sign-in page:** provider CSP, anti-embedding rules, regional availability, DRM, and WebRTC requirements can prevent proxy embedding. Kasumi cannot override provider policies or guarantee that a given game/service works through a browser proxy. Test the provider's own browser compatibility and account terms.
- **SharedArrayBuffer is unavailable:** confirm the origin receives `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Third-party resources that do not opt into cross-origin isolation may be blocked.
