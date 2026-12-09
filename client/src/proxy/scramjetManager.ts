import type { ProxyTransport } from "@mercuryworkshop/proxy-transports";
import type { Controller, Frame } from "@mercuryworkshop/scramjet-controller";
import { client as wispClient } from "@mercuryworkshop/wisp-js/client";

export type TransportName = "libcurl" | "epoxy";
export type ConnectionHealth = {
  connected: boolean;
  latency: number | null;
  jitter: number | null;
  transport: TransportName;
};

class ScramjetManager {
  private controller: Controller | null = null;
  private initialization: Promise<void> | null = null;
  private transport: TransportName = "libcurl";
  private reconnectTimer: number | null = null;
  private healthTimer: number | null = null;
  private lastVideoSample: { video: HTMLVideoElement; frames: number; at: number } | null = null;
  private wispUrl = new URL(`${import.meta.env.BASE_URL}wisp/`, location.origin).href
    .replace(/^http:/, "ws:")
    .replace(/^https:/, "wss:");
  private reconnectAttempt = 0;
  private health: ConnectionHealth = {
    connected: false,
    latency: null,
    jitter: null,
    transport: "libcurl",
  };
  private readonly healthListeners = new Set<
    (health: ConnectionHealth) => void
  >();

  async initialize(): Promise<void> {
    if (this.controller) return;
    if (this.initialization) return this.initialization;
    this.initialization = this.initializeController().finally(() => {
      if (!this.controller) this.initialization = null;
    });
    return this.initialization;
  }

  configureWisp(url: string): void {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
      throw new Error("Wisp URL must use ws:// or wss://.");
    }
    if (!parsed.pathname.endsWith("/")) {
      parsed.pathname += "/";
    }
    const nextUrl = parsed.href;
    if (nextUrl === this.wispUrl) return;
    this.wispUrl = nextUrl;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.healthTimer !== null) {
      window.clearTimeout(this.healthTimer);
      this.healthTimer = null;
    }
    this.reconnectAttempt = 0;
    this.health = {
      connected: false,
      latency: null,
      jitter: null,
      transport: this.transport,
    };
    this.emitHealth();
    if (this.controller) void this.replaceTransport(this.transport);
  }

  private async initializeController(): Promise<void> {
    if (!("serviceWorker" in navigator)) {
      throw new Error("This browser does not support service workers.");
    }

    await this.loadClassicScript(this.assetUrl("scramjet/scramjet.js"));
    await this.loadClassicScript(this.assetUrl("controller/controller.api.js"));
    const [{ defaultConfigDev }, { Controller: ScramjetController }] =
      await Promise.all([
        import("@mercuryworkshop/scramjet"),
        import("@mercuryworkshop/scramjet-controller"),
      ]);

    const registration = await navigator.serviceWorker.register(
      this.assetUrl("controller.sw.js"),
      { scope: import.meta.env.BASE_URL },
    );
    const serviceWorker = await this.waitForController(registration);
    const transport = await this.createTransport("libcurl");
    this.controller = new ScramjetController({
      serviceworker: serviceWorker,
      transport,
      config: {
        prefix: this.assetUrl("~/sj/"),
        scramjetPath: this.assetUrl("scramjet/scramjet.js"),
        injectPath: this.assetUrl("controller/controller.inject.js"),
        wasmPath: this.assetUrl("scramjet/scramjet.wasm"),
      },
      scramjetConfig: defaultConfigDev,
    });
    await this.controller.wait();
    this.transport = "libcurl";
    this.health.transport = this.transport;
    this.probeWisp();
  }

  createProxiedFrame(containerEl: HTMLElement): Frame {
    if (!this.controller) {
      throw new Error("Scramjet is not initialized yet.");
    }
    let iframe: HTMLIFrameElement;
    if (containerEl instanceof HTMLIFrameElement) {
      iframe = containerEl;
    } else {
      iframe = document.createElement("iframe");
      iframe.title = "Cloud game stream";
      iframe.allow =
        "autoplay; fullscreen; gamepad; microphone; camera; clipboard-read; clipboard-write";
      iframe.allowFullscreen = true;
      iframe.referrerPolicy = "no-referrer";
      containerEl.replaceChildren(iframe);
    }
    return this.controller.createFrame(iframe);
  }

  navigateProxied(url: string): void {
    const frame = this.controller?.frames.at(-1);
    if (!frame) {
      throw new Error("Open a proxied frame before navigating.");
    }
    frame.go(this.normalizeUrl(url));
  }

  async checkConnectionHealth(): Promise<ConnectionHealth> {
    const startedAt = performance.now();
    const result = await new Promise<number>((resolve, reject) => {
      const connection = new wispClient.ClientConnection(this.wispUrl);
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        connection.close();
        reject(new Error("Wisp health check timed out."));
      }, 5000);
      connection.onopen = () => {
        if (settled) return;
        settled = true;
        const latency = performance.now() - startedAt;
        window.clearTimeout(timeout);
        connection.close();
        resolve(latency);
      };
      connection.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        connection.close();
        reject(new Error("Unable to connect to the Wisp server."));
      };
      connection.onclose = () => {
        window.clearTimeout(timeout);
        if (settled) return;
        settled = true;
        reject(new Error("The Wisp server closed the connection."));
      };
    });

    const previous = this.health.latency;
    this.health = {
      connected: true,
      latency: Math.round(result),
      jitter: previous === null ? 0 : Math.round(Math.abs(result - previous)),
      transport: this.transport,
    };
    this.reconnectAttempt = 0;
    this.emitHealth();
    if (this.healthTimer !== null) window.clearTimeout(this.healthTimer);
    this.healthTimer = window.setTimeout(() => {
      this.healthTimer = null;
      this.probeWisp();
    }, 10000);
    return this.health;
  }

  subscribe(listener: (health: ConnectionHealth) => void): () => void {
    this.healthListeners.add(listener);
    listener(this.health);
    return () => this.healthListeners.delete(listener);
  }

  reconnectFrame(): void {
    const frame = this.controller?.frames.at(-1);
    if (!frame) throw new Error("No stream is currently open.");
    frame.reload();
  }

  readStreamFps(): number | null {
    const video = this.controller?.frames.at(-1)?.element.contentDocument?.querySelector("video");
    if (!video || typeof video.getVideoPlaybackQuality !== "function") return null;
    const frames = video.getVideoPlaybackQuality().totalVideoFrames;
    const now = performance.now();
    const previous = this.lastVideoSample;
    this.lastVideoSample = { video, frames, at: now };
    if (!previous || previous.video !== video || now === previous.at) return null;
    return Math.max(0, Math.round(((frames - previous.frames) * 1000) / (now - previous.at)));
  }

  dispatchKey(key: string, type: "keydown" | "keyup"): void {
    const target = this.controller?.frames.at(-1)?.element.contentWindow;
    if (!target) return;
    const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
    target.document.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
  }

  dispatchPointer(type: "pointermove" | "pointerdown" | "pointerup", x: number, y: number): void {
    const target = this.controller?.frames.at(-1)?.element.contentWindow;
    if (!target) return;
    target.document.dispatchEvent(
      new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, pointerId: 1 }),
    );
  }

  private async waitForController(
    registration: ServiceWorkerRegistration,
  ): Promise<ServiceWorker> {
    if (navigator.serviceWorker.controller) {
      return navigator.serviceWorker.controller;
    }
    const activeWorker =
      registration.active ?? registration.installing ?? registration.waiting;
    if (!activeWorker) {
      throw new Error("The Scramjet service worker did not activate.");
    }
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error("Timed out waiting for Scramjet control.")),
        15000,
      );
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => {
          window.clearTimeout(timeout);
          resolve();
        },
        { once: true },
      );
    });
    const controller = navigator.serviceWorker.controller;
    if (!controller) {
      throw new Error("The page is not controlled by the Scramjet worker.");
    }
    return controller;
  }

  private normalizeUrl(input: string): string {
    const value = input.trim();
    if (!value) throw new Error("Enter a destination URL.");
    const withProtocol = /^[a-z][a-z\d+.-]*:/i.test(value)
      ? value
      : `https://${value}`;
    const parsed = new URL(withProtocol);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Only HTTP and HTTPS destinations are supported.");
    }
    return parsed.href;
  }

  private loadClassicScript(src: string): Promise<void> {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing?.dataset.loaded === "true") return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = existing ?? document.createElement("script");
      script.src = src;
      script.async = false;
      script.onload = () => {
        script.dataset.loaded = "true";
        resolve();
      };
      script.onerror = () => reject(new Error(`Could not load ${src}.`));
      if (!existing) document.head.append(script);
    });
  }

  private assetUrl(path: string): string {
    return `${import.meta.env.BASE_URL}${path}`;
  }

  private async createTransport(name: TransportName): Promise<ProxyTransport> {
    if (name === "libcurl") {
      const { default: LibcurlClient } = await import(
        "@mercuryworkshop/libcurl-transport"
      );
      return new LibcurlClient({ wisp: this.wispUrl });
    }
    const { default: EpoxyClient } = await import(
      "@mercuryworkshop/epoxy-transport"
    );
    return new EpoxyClient({ wisp: this.wispUrl });
  }

  private async replaceTransport(name: TransportName): Promise<void> {
    try {
      const transport = await this.createTransport(name);
      this.controller?.setTransport(transport);
      this.probeWisp();
    } catch (error) {
      this.health.connected = false;
      this.emitHealth();
      console.warn("Could not switch Wisp transports:", error);
      this.scheduleReconnect();
    }
  }

  private probeWisp(): void {
    void this.checkConnectionHealth().catch((error: unknown) => {
      this.health = {
        ...this.health,
        connected: false,
      };
      this.emitHealth();
      console.warn("Wisp connection health check failed:", error);
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    const delay = Math.min(1000 * 2 ** this.reconnectAttempt, 30000);
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(async () => {
      this.reconnectTimer = null;
      this.transport = this.transport === "libcurl" ? "epoxy" : "libcurl";
      try {
        if (this.controller) {
          const transport = await this.createTransport(this.transport);
          await transport.init();
          this.controller.setTransport(transport);
        }
        this.health.transport = this.transport;
        this.emitHealth();
        this.probeWisp();
      } catch (error) {
        this.health.connected = false;
        this.emitHealth();
        console.error("Could not reconnect the Wisp transport:", error);
        this.scheduleReconnect();
      }
    }, delay);
  }

  private emitHealth(): void {
    for (const listener of this.healthListeners) listener(this.health);
  }
}

export const scramjetManager = new ScramjetManager();
