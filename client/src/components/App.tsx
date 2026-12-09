import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  Gamepad2,
  Heart,
  Languages,
  Link2,
  MonitorPlay,
  Plus,
  Settings,
  Shield,
  Sparkles,
  Star,
  Wifi,
  X,
} from "lucide-react";
import {
  scramjetManager,
  type ConnectionHealth,
} from "../proxy/scramjetManager";
import {
  loadStore,
  saveStore,
  type GamePreset,
  type KasumiStore,
  type SavedGame,
} from "../state/store";
import { StreamHUD } from "./StreamHUD";

type Service = {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  url: string;
  icon: "nvidia" | "xbox" | "moonlight";
  accent: string;
};

const services: Service[] = [
  {
    id: "geforce",
    name: "GeForce NOW",
    subtitle: "Your games, anywhere.",
    category: "CLOUD GAMING",
    url: "https://play.geforcenow.com",
    icon: "nvidia",
    accent: "#76b900",
  },
  {
    id: "xbox",
    name: "Xbox Cloud Gaming",
    subtitle: "Play the games you love.",
    category: "CLOUD GAMING",
    url: "https://www.xbox.com/play",
    icon: "xbox",
    accent: "#107c10",
  },
  {
    id: "moonlight",
    name: "PC Remote Play",
    subtitle: "Stream from your own PC.",
    category: "YOUR GAMING PC",
    url: "",
    icon: "moonlight",
    accent: "#7b72f6",
  },
];

const labels = {
  en: {
    home: "Home",
    library: "Your shelf",
    settings: "Settings",
    welcome: "Your games,",
    welcomeAccent: "your space.",
    intro: "A quieter place to play. Pick up where you left off.",
    services: "Play somewhere",
    servicesHint: "Choose a service to start streaming",
    shelf: "Your shelf",
    shelfHint: "Pinned games and recently played",
    favorites: "Pinned",
    recent: "Recently played",
    settingsTitle: "Your setup",
    settingsHint: "Make Kasumi feel like yours.",
    link: "Link account",
    launch: "Open service",
    signIn: "Sign in",
    connected: "Linked",
    empty: "Your shelf is waiting. Pin a service to keep it close.",
  },
  ja: {
    home: "ホーム",
    library: "マイシェルフ",
    settings: "設定",
    welcome: "あなたのゲーム、",
    welcomeAccent: "あなたの空間。",
    intro: "静かな場所で、続きをプレイしよう。",
    services: "サービスを選ぶ",
    servicesHint: "サービスを選んでストリーミングを開始",
    shelf: "マイシェルフ",
    shelfHint: "お気に入りと最近のプレイ",
    favorites: "お気に入り",
    recent: "最近プレイ",
    settingsTitle: "環境設定",
    settingsHint: "Kasumiを自分好みに。",
    link: "アカウント連携",
    launch: "サービスを開く",
    signIn: "サインイン",
    connected: "連携済み",
    empty: "サービスをお気に入りに追加してみましょう。",
  },
} as const;

function ServiceMark({ service }: { service: Service }) {
  if (service.icon === "nvidia") return <span className="nvidia-mark">N</span>;
  if (service.icon === "xbox") return <span className="xbox-mark">X</span>;
  return <Gamepad2 size={23} />;
}

export function App() {
  const [store, setStore] = useState<KasumiStore>(loadStore);
  const [activePage, setActivePage] = useState<"home" | "shelf" | "settings">("home");
  const [activeService, setActiveService] = useState<Service | null>(null);
  const [authMode, setAuthMode] = useState(false);
  const [showHud, setShowHud] = useState(false);
  const [ready, setReady] = useState(false);
  const [proxyError, setProxyError] = useState("");
  const [wispTestResult, setWispTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [health, setHealth] = useState<ConnectionHealth>({
    connected: false,
    latency: null,
    jitter: null,
    transport: "libcurl",
  });
  const gamepadHold = useRef<number | null>(null);
  const t = labels[store.settings.language];

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    try {
      scramjetManager.configureWisp(store.settings.wispServerUrl);
    } catch (error) {
      setProxyError(error instanceof Error ? error.message : String(error));
    }
  }, [store.settings.wispServerUrl]);

  useEffect(() => {
    let active = true;
    scramjetManager.initialize()
      .then(() => active && setReady(true))
      .catch((error: unknown) => {
        if (active) setProxyError(error instanceof Error ? error.message : String(error));
      });
    const unsubscribe = scramjetManager.subscribe(setHealth);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!activeService) return;
    let frame = 0;
    let opened = false;
    const poll = () => {
      const pad = Array.from(navigator.getGamepads()).find((gamepad) => gamepad?.connected);
      const held = Boolean(pad?.buttons[9]?.pressed && pad.buttons[8]?.pressed);
      if (held) {
        gamepadHold.current ??= performance.now();
        if (!opened && performance.now() - gamepadHold.current >= 700) {
          opened = true;
          setShowHud((shown) => !shown);
        }
      } else {
        gamepadHold.current = null;
        opened = false;
      }
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(frame);
  }, [activeService]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.shiftKey && event.key === "Tab") {
        event.preventDefault();
        setShowHud((shown) => !shown);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const moonlightUrl = useMemo(() => {
    const { moonlightHost, moonlightPort } = store.settings;
    if (!moonlightHost.trim()) return "";
    if (!Number.isInteger(moonlightPort) || moonlightPort < 1 || moonlightPort > 65535) return "";
    let host: string;
    try {
      const parsed = new URL(`https://${moonlightHost.trim()}`);
      if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) return "";
      host = parsed.hostname;
    } catch {
      return "";
    }
    return `https://${host}:${moonlightPort}`;
  }, [store.settings]);

  const updateSettings = (patch: Partial<KasumiStore["settings"]>) =>
    setStore((current) => ({
      ...current,
      settings: { ...current.settings, ...patch },
    }));

  const launch = useCallback((service: Service, auth = false, game?: SavedGame) => {
    if (!ready) {
      setProxyError("The Scramjet service worker is not ready yet. Reload the page and try again.");
      return;
    }
    if (service.id === "moonlight" && !moonlightUrl && !game) {
      setActivePage("settings");
      setProxyError("Add your Sunshine host address in Settings first.");
      return;
    }
    setProxyError("");
    setActiveService(service);
    setAuthMode(auth);
    setShowHud(false);
    setStore((current) => ({
      ...current,
      recent: [
        {
          id: service.id,
          playedAt: Date.now(),
          ...(game ? { gameTitle: game.title, gameId: game.id } : {}),
        },
        ...current.recent.filter(
          (entry) => entry.id !== service.id || entry.gameId !== game?.id,
        ),
      ].slice(0, 8),
    }));
    requestAnimationFrame(() => {
      const frameContainer = document.getElementById("stream-frame");
      if (!frameContainer) return;
      try {
        scramjetManager.createProxiedFrame(frameContainer);
        const url = auth
          ? service.id === "geforce"
            ? "https://www.nvidia.com/account/"
            : service.id === "xbox"
              ? "https://www.microsoft.com/account"
              : service.url || moonlightUrl
          : game?.url ?? (service.id === "moonlight" ? moonlightUrl : service.url);
        scramjetManager.navigateProxied(url);
      } catch (error) {
        setProxyError(error instanceof Error ? error.message : String(error));
      }
    });
  }, [ready, moonlightUrl]);

  const toggleFavorite = (id: string) =>
    setStore((current) => ({
      ...current,
      favorites: current.favorites.includes(id)
        ? current.favorites.filter((favorite) => favorite !== id)
        : [...current.favorites, id],
    }));

  const selectedServices = store.favorites
    .map((id) => services.find((service) => service.id === id))
    .filter((service): service is Service => Boolean(service));
  const togglePinnedGame = (id: string) =>
    setStore((current) => ({
      ...current,
      pinnedGames: current.pinnedGames.includes(id)
        ? current.pinnedGames.filter((gameId) => gameId !== id)
        : [...current.pinnedGames, id],
    }));
  const addGame = (game: SavedGame) =>
    setStore((current) => ({ ...current, games: [...current.games, game] }));
  const updateGamePreset = (id: string, patch: Partial<GamePreset>) =>
    setStore((current) => {
      const preset: GamePreset = current.presets[id] ?? {
        aspectRatio: "16:9",
        zoom: 100,
        controllerProfile: "Default",
      };
      return {
        ...current,
        presets: { ...current.presets, [id]: { ...preset, ...patch } },
      };
    });

  const closeStream = () => {
    setActiveService(null);
    setAuthMode(false);
    setShowHud(false);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setActivePage("home"); }}>
          <span className="brand-glyph">霞</span>
          <span><strong>KASUMI</strong><small>WEB LOUNGE</small></span>
        </a>
        <span className="nav-caption">SPACE</span>
        <nav className="side-nav">
          <button className={activePage === "home" ? "nav-item active" : "nav-item"} onClick={() => setActivePage("home")}><MonitorPlay size={17} />{t.home}</button>
          <button className={activePage === "shelf" ? "nav-item active" : "nav-item"} onClick={() => setActivePage("shelf")}><Heart size={17} />{t.library}<span className="nav-count">{store.favorites.length}</span></button>
        </nav>
        <span className="nav-caption settings-caption">PREFERENCES</span>
        <nav className="side-nav">
          <button className={activePage === "settings" ? "nav-item active" : "nav-item"} onClick={() => setActivePage("settings")}><Settings size={17} />{t.settings}</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="connection-card">
            <span className={ready && health.connected ? "status-dot connected" : "status-dot"} />
            <div><strong>{ready && health.connected ? "All systems ready" : ready ? "Starting proxy…" : "Preparing your space"}</strong><small>{health.latency === null ? "Wisp · waiting for response" : `Wisp · ${health.latency} ms`}</small></div>
          </div>
          <a className="help-link" href="https://github.com/1020284/the-solution" target="_blank" rel="noreferrer"><CircleHelp size={15} /> Help & support <ArrowUpRight size={13} /></a>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Kasumi</span><span className="breadcrumb-slash">/</span><strong>{activePage === "home" ? t.home : activePage === "shelf" ? t.library : t.settings}</strong></div>
          <div className="topbar-actions">
            <span className="online-indicator"><span className={health.connected ? "status-dot connected" : "status-dot"} />{health.connected ? "READY TO PLAY" : "CONNECTING"}</span>
            <button className="language-toggle" onClick={() => updateSettings({ language: store.settings.language === "en" ? "ja" : "en" })} aria-label="Switch language"><Languages size={15} />{store.settings.language === "en" ? "EN" : "日本語"}</button>
            <button className="profile-button"><span className="avatar">K</span><ChevronDown size={14} /></button>
          </div>
        </header>

        <div className="page-scroll">
          {activePage === "settings" ? (
            <SettingsPage
              store={store}
              onChange={updateSettings}
              onPresetChange={updateGamePreset}
              onTestWisp={async (url) => {
                scramjetManager.configureWisp(url);
                return scramjetManager.checkConnectionHealth();
              }}
              wispTestResult={wispTestResult}
              setWispTestResult={setWispTestResult}
            />
          ) : activePage === "shelf" ? (
            <ShelfPage services={services} favoriteServices={selectedServices} games={store.games} pinnedGames={store.pinnedGames} recent={store.recent} t={t} onLaunch={launch} onAddGame={addGame} onPin={toggleFavorite} onPinGame={togglePinnedGame} signedIn={store.signedIn} />
          ) : (
            <HomePage services={services} favorites={store.favorites} games={store.games} pinnedGames={store.pinnedGames} recent={store.recent} t={t} onLaunch={launch} onPin={toggleFavorite} onPinGame={togglePinnedGame} signedIn={store.signedIn} />
          )}

          {proxyError && <div className="toast-error" role="alert"><Shield size={16} /><span>{proxyError}</span><button onClick={() => setProxyError("")} aria-label="Dismiss"><X size={15} /></button></div>}
          <footer className="site-footer"><span>MADE FOR YOUR MOMENTS</span><span>Kasumi Web <span className="footer-dot">·</span> v1.0</span></footer>
        </div>
      </main>

      {activeService && (
        <div className="stream-overlay">
          <div className="stream-topbar">
            <div className="stream-service-mark" style={{ "--service-accent": activeService.accent } as React.CSSProperties}><ServiceMark service={activeService} /></div>
            <div className="stream-title"><strong>{authMode ? `${t.signIn} · ${activeService.name}` : activeService.name}</strong><span>{authMode ? "Secure account sign-in" : "Your stream is ready"}</span></div>
            <button className="stream-tool" onClick={() => setShowHud((shown) => !shown)}><Gamepad2 size={17} /> HUD <kbd>⇧ TAB</kbd></button>
            <button className="icon-button close-stream" onClick={closeStream} aria-label="Close stream"><X size={19} /></button>
          </div>
          <div className="stream-viewport" id="stream-frame">
            {!ready && <div className="frame-placeholder"><Wifi size={21} /><strong>Connecting to your service</strong><span>Waiting for the local Scramjet worker…</span></div>}
          </div>
          <div className="stream-bottombar">
            <button className="text-button" onClick={() => setShowHud((shown) => !shown)}><Gamepad2 size={15} /> Stream controls</button>
            {authMode ? (
              <button className="primary-small" onClick={() => { setStore((current) => ({ ...current, signedIn: { ...current.signedIn, [activeService.id]: true } })); setAuthMode(false); }}>I’m signed in <Check size={14} /></button>
            ) : (
              <button className="text-button" onClick={() => launch(activeService, true)}><Link2 size={15} />{t.link}</button>
            )}
          </div>
          {showHud && <StreamHUD health={health} deadzone={store.settings.deadzone} layout={store.settings.controllerLayout} onDeadzoneChange={(deadzone) => updateSettings({ deadzone })} onLayoutChange={(controllerLayout) => updateSettings({ controllerLayout })} onReconnect={() => { try { scramjetManager.reconnectFrame(); } catch (error) { setProxyError(error instanceof Error ? error.message : String(error)); } }} onClose={() => setShowHud(false)} />}
          <button className="floating-hud-pill" onClick={() => setShowHud((shown) => !shown)} aria-label="Toggle stream controls"><Gamepad2 size={18} /><span>HUD</span></button>
          <div className="stream-signin-note"><Shield size={13} /> Sign-in flows and service availability are controlled by each provider.</div>
        </div>
      )}
    </div>
  );
}

type Copy = (typeof labels)[keyof typeof labels];

function HomePage({ services: allServices, favorites, games, pinnedGames, recent, t, onLaunch, onPin, onPinGame, signedIn }: {
  services: Service[];
  favorites: string[];
  games: SavedGame[];
  pinnedGames: string[];
  recent: KasumiStore["recent"];
  t: Copy;
  onLaunch: (service: Service, auth?: boolean, game?: SavedGame) => void;
  onPin: (id: string) => void;
  onPinGame: (id: string) => void;
  signedIn: Record<string, boolean>;
}) {
  const recentServices = recent
    .map((entry) => allServices.find((service) => service.id === entry.id))
    .filter((service): service is Service => Boolean(service));
  return (
    <div className="home-page">
      <section className="welcome-panel">
        <div className="welcome-copy">
          <span className="eyebrow"><Sparkles size={13} /> YOUR GAMING LOUNGE</span>
          <h1>{t.welcome}<br /><em>{t.welcomeAccent}</em></h1>
          <p>{t.intro}</p>
          <button className="primary-button" onClick={() => onLaunch(allServices[0])}>{t.launch}<ArrowUpRight size={16} /></button>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-ring ring-one" /><div className="art-ring ring-two" /><div className="art-orb">霞</div><div className="art-spark spark-one">✦</div><div className="art-spark spark-two">✧</div>
          <span className="art-label">A LITTLE SPACE<br />JUST FOR YOU</span>
        </div>
        <div className="welcome-index"><span>01</span><i />03</div>
      </section>

      <section className="section-block">
        <div className="section-heading"><div><span className="eyebrow">YOUR GATEWAYS</span><h2>{t.services}</h2><p>{t.servicesHint}</p></div><span className="section-index">01 — SERVICES</span></div>
        <div className="service-grid">
          {allServices.map((service, index) => (
            <article className="service-card" style={{ "--service-accent": service.accent } as React.CSSProperties} key={service.id}>
              <div className="service-card-top"><span className="service-category">{service.category}</span><button className={favorites.includes(service.id) ? "pin-button pinned" : "pin-button"} onClick={() => onPin(service.id)} aria-label={favorites.includes(service.id) ? "Unpin service" : "Pin service"}><Star size={15} fill={favorites.includes(service.id) ? "currentColor" : "none"} /></button></div>
              <div className="service-brand"><span className="service-logo"><ServiceMark service={service} /></span><span className="service-live"><i /> {signedIn[service.id] ? t.connected.toUpperCase() : "READY WHEN YOU ARE"}</span></div>
              <h3>{service.name}</h3><p className="service-subtitle">{service.subtitle}</p>
              <div className="service-card-bottom"><button className="service-launch" onClick={() => onLaunch(service)}>{t.launch}<ArrowUpRight size={15} /></button><button className="service-link" onClick={() => onLaunch(service, true)}><Link2 size={15} />{signedIn[service.id] ? t.connected : t.link}</button></div>
              <span className="card-watermark">{String(index + 1).padStart(2, "0")}</span>
            </article>
          ))}
        </div>
      </section>

      {pinnedGames.length > 0 && (
        <section className="section-block">
          <div className="section-heading"><div><span className="eyebrow">READY WHEN YOU ARE</span><h2>{t.favorites}</h2></div><span className="section-index">PINNED GAMES</span></div>
          <div className="game-grid">
            {games.filter((game) => pinnedGames.includes(game.id)).map((game) => {
              const service = allServices.find((item) => item.id === game.serviceId);
              return service ? <article className="game-card" key={game.id}><button className="game-open" onClick={() => onLaunch(service, false, game)}><span className="game-card-mark" style={{ color: service.accent }}><ServiceMark service={service} /></span><span><strong>{game.title}</strong><small>{service.name}</small></span><ArrowUpRight size={15} /></button><button className="game-unpin" aria-label="Unpin game" onClick={() => onPinGame(game.id)}><Star size={14} fill="currentColor" /></button></article> : null;
            })}
          </div>
        </section>
      )}

      <section className="shelf-section section-block">
        <div className="section-heading"><div><span className="eyebrow">A PLACE TO PICK UP</span><h2>{t.shelf}</h2><p>{t.shelfHint}</p></div><span className="section-index">02 — LIBRARY</span></div>
        {recentServices.length ? <div className="recent-row">{recentServices.slice(0, 3).map((service) => <button key={service.id} className="recent-card" onClick={() => onLaunch(service)}><span className="recent-mark" style={{ color: service.accent }}><ServiceMark service={service} /></span><span><strong>{service.name}</strong><small>{recent.find((entry) => entry.id === service.id) ? new Date(recent.find((entry) => entry.id === service.id)!.playedAt).toLocaleDateString() : ""}</small></span><ArrowUpRight size={15} /></button>)}</div> : <div className="empty-shelf"><div className="empty-glyph"><Gamepad2 size={19} /></div><div><strong>{t.empty}</strong><span>Services you play will appear here, too.</span></div><button onClick={() => allServices[0] && onPin(allServices[0].id)}><Plus size={15} /> Add to shelf</button></div>}
      </section>
    </div>
  );
}

function ShelfPage({ services: allServices, favoriteServices, games, pinnedGames, recent, t, onLaunch, onAddGame, onPin, onPinGame, signedIn }: {
  services: Service[];
  favoriteServices: Service[];
  games: SavedGame[];
  pinnedGames: string[];
  recent: KasumiStore["recent"];
  t: Copy;
  onLaunch: (service: Service, auth?: boolean, game?: SavedGame) => void;
  onAddGame: (game: SavedGame) => void;
  onPin: (id: string) => void;
  onPinGame: (id: string) => void;
  signedIn: Record<string, boolean>;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [serviceId, setServiceId] = useState(allServices[0]?.id ?? "");
  const [formError, setFormError] = useState("");
  const submitGame = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("Use an HTTP or HTTPS game URL.");
      }
      onAddGame({
        id: crypto.randomUUID(),
        title: title.trim(),
        url: parsed.href,
        serviceId,
      });
      setTitle("");
      setUrl("");
      setFormError("");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Enter a valid game URL.");
    }
  };
  return (
    <div className="settings-page">
      <div className="settings-title"><span className="eyebrow">YOUR COLLECTION</span><h1>{t.shelf}</h1><p>{t.shelfHint}</p></div>
      <div className="section-heading compact"><div><h2>{t.favorites}</h2></div><span className="section-index">{favoriteServices.length} PINNED</span></div>
      {favoriteServices.length ? <div className="service-grid">{favoriteServices.map((service, index) => <div key={service.id}><ServiceTile service={service} signedIn={Boolean(signedIn[service.id])} onLaunch={onLaunch} onPin={onPin} index={index} /></div>)}</div> : <div className="empty-shelf"><div className="empty-glyph"><Heart size={18} /></div><div><strong>{t.empty}</strong></div></div>}
      <div className="section-heading compact recent-list-heading"><div><h2>Games</h2><p>Save launch links to your game library.</p></div><span className="section-index">{games.length} SAVED</span></div>
      <form className="add-game-form" onSubmit={submitGame}>
        <label><span>Game title</span><input required maxLength={70} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. My game" /></label>
        <label><span>Launch URL</span><input required type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" /></label>
        <label><span>Service</span><select value={serviceId} onChange={(event) => setServiceId(event.target.value)}>{allServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
        <button type="submit"><Plus size={14} /> Add game</button>
        {formError && <p className="form-error" role="alert">{formError}</p>}
      </form>
      {games.length > 0 && <div className="game-grid saved-games">{games.map((game) => {
        const service = allServices.find((item) => item.id === game.serviceId);
        if (!service) return null;
        const pinned = pinnedGames.includes(game.id);
        return <article className="game-card" key={game.id}><span className="game-card-mark" style={{ color: service.accent }}><ServiceMark service={service} /></span><span><strong>{game.title}</strong><small>{service.name}</small></span><button className="game-play" onClick={() => onLaunch(service, false, game)} aria-label={`Launch ${game.title}`}><ArrowUpRight size={15} /></button><button className={pinned ? "game-unpin" : "game-pin"} onClick={() => onPinGame(game.id)} aria-label={pinned ? "Unpin game" : "Pin game"}><Star size={14} fill={pinned ? "currentColor" : "none"} /></button></article>;
      })}</div>}
      <div className="section-heading compact recent-list-heading"><div><h2>{t.recent}</h2></div></div>
      {recent.length ? <div className="recent-list">{recent.map((entry) => {
        const service = allServices.find((item) => item.id === entry.id);
        const game = entry.gameId ? games.find((item) => item.id === entry.gameId) : undefined;
        return service ? <button className="recent-card" key={`${entry.id}-${entry.gameId ?? "service"}-${entry.playedAt}`} onClick={() => onLaunch(service, false, game)}><span className="recent-mark" style={{ color: service.accent }}><ServiceMark service={service} /></span><span><strong>{entry.gameTitle ?? service.name}</strong><small>{new Date(entry.playedAt).toLocaleString()}</small></span><ArrowUpRight size={15} /></button> : null;
      })}</div> : <p className="muted-copy">Your recent sessions will show up here.</p>}
    </div>
  );
}

function ServiceTile({ service, signedIn, onLaunch, onPin, index }: {
  service: Service;
  signedIn: boolean;
  onLaunch: (service: Service, auth?: boolean) => void;
  onPin: (id: string) => void;
  index: number;
}) {
  return <article className="service-card shelf-service" style={{ "--service-accent": service.accent } as React.CSSProperties}><div className="service-card-top"><span className="service-category">{service.category}</span><button className="pin-button pinned" onClick={() => onPin(service.id)} aria-label="Unpin"><Star size={15} fill="currentColor" /></button></div><div className="service-brand"><span className="service-logo"><ServiceMark service={service} /></span><span className="service-live"><i />{signedIn ? "LINKED" : "READY WHEN YOU ARE"}</span></div><h3>{service.name}</h3><p className="service-subtitle">{service.subtitle}</p><div className="service-card-bottom"><button className="service-launch" onClick={() => onLaunch(service)}>{labels.en.launch}<ArrowUpRight size={15} /></button><button className="service-link" onClick={() => onLaunch(service, true)}><Link2 size={15} />{signedIn ? labels.en.connected : labels.en.link}</button></div><span className="card-watermark">{String(index + 1).padStart(2, "0")}</span></article>;
}

function SettingsPage({ store, onChange, onPresetChange, onTestWisp, wispTestResult, setWispTestResult }: {
  store: KasumiStore;
  onChange: (patch: Partial<KasumiStore["settings"]>) => void;
  onPresetChange: (id: string, patch: Partial<GamePreset>) => void;
  onTestWisp: (url: string) => Promise<ConnectionHealth>;
  wispTestResult: { ok: boolean; message: string } | null;
  setWispTestResult: (result: { ok: boolean; message: string } | null) => void;
}) {
  const [wispDraft, setWispDraft] = useState(store.settings.wispServerUrl);
  const [testingWisp, setTestingWisp] = useState(false);

  useEffect(() => {
    setWispDraft(store.settings.wispServerUrl);
  }, [store.settings.wispServerUrl]);

  const testWisp = async () => {
    setTestingWisp(true);
    setWispTestResult(null);
    try {
      const result = await onTestWisp(wispDraft);
      setWispTestResult({
        ok: true,
        message: `Connected · ${result.latency ?? "—"} ms · ${result.transport}`,
      });
    } catch (error) {
      setWispTestResult({
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTestingWisp(false);
    }
  };
  const saveWisp = () => {
    try {
      const parsed = new URL(wispDraft.trim());
      if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
        throw new Error("Wisp URL must use ws:// or wss://.");
      }
      if (!parsed.pathname.endsWith("/")) parsed.pathname += "/";
      onChange({ wispServerUrl: parsed.href });
      setWispDraft(parsed.href);
      setWispTestResult({ ok: true, message: "Wisp URL saved in this browser." });
    } catch (error) {
      setWispTestResult({
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return (
    <div className="settings-page">
      <div className="settings-title"><span className="eyebrow">A SPACE OF YOUR OWN</span><h1>{labels[store.settings.language].settingsTitle}</h1><p>{labels[store.settings.language].settingsHint}</p></div>
      <div className="settings-layout">
        <section className="settings-panel"><div className="settings-panel-heading"><span className="settings-icon"><Languages size={18} /></span><div><h2>Language & display</h2><p>Choose how Kasumi appears.</p></div></div>
          <label className="setting-row"><span><strong>Interface language</strong><small>English or Japanese</small></span><select value={store.settings.language} onChange={(event) => onChange({ language: event.target.value as "en" | "ja" })}><option value="en">English</option><option value="ja">日本語</option></select></label>
          <label className="setting-row"><span><strong>Controller layout</strong><small>Swap Nintendo face-button labels</small></span><select value={store.settings.controllerLayout} onChange={(event) => onChange({ controllerLayout: event.target.value as "xbox" | "nintendo" })}><option value="xbox">Xbox</option><option value="nintendo">Nintendo</option></select></label>
          <label className="setting-row"><span><strong>Stick deadzone</strong><small>Reduce unwanted stick drift</small></span><span className="range-setting"><input type="range" min="0" max="0.5" step="0.01" value={store.settings.deadzone} onChange={(event) => onChange({ deadzone: Number(event.target.value) })} /><b>{Math.round(store.settings.deadzone * 100)}%</b></span></label>
        </section>

        <section className="settings-panel wisp-settings-panel">
          <div className="settings-panel-heading"><span className="settings-icon"><Wifi size={18} /></span><div><h2>Wisp server</h2><p>Connect this static Pages site to your self-hosted Wisp endpoint.</p></div></div>
          <label className="wisp-url-field"><span>WebSocket URL</span><input value={wispDraft} onChange={(event) => { setWispDraft(event.target.value); setWispTestResult(null); }} placeholder="wss://games.example.com/wisp/" spellCheck={false} /></label>
          <div className="wisp-actions">
            <button type="button" onClick={testWisp} disabled={testingWisp}>{testingWisp ? "Testing…" : "Test connection"}</button>
            <button type="button" className="wisp-save-button" onClick={saveWisp}>Save URL</button>
            {wispTestResult && <span className={wispTestResult.ok ? "wisp-test-result success" : "wisp-test-result"} role="status">{wispTestResult.message}</span>}
          </div>
        </section>

        <section className="settings-panel"><div className="settings-panel-heading"><span className="settings-icon nvidia-setting">N</span><div><h2>GeForce NOW region</h2><p>Select the provider region you use.</p></div></div>
          <label className="setting-row"><span><strong>Alliance provider</strong><small>NVIDIA or a regional partner</small></span><select value={store.settings.provider} onChange={(event) => onChange({ provider: event.target.value })}><option>NVIDIA</option><option>ABYA</option><option>GCL</option><option>GFN.AM</option><option>Game+ (Korea)</option><option>StarHub</option><option>SoftBank</option><option>Other regional provider</option></select></label>
        </section>

        <section className="settings-panel"><div className="settings-panel-heading"><span className="settings-icon"><MonitorPlay size={18} /></span><div><h2>PC Remote Play</h2><p>Connect to a Sunshine host reachable from this server.</p></div></div>
          <label className="setting-row"><span><strong>Sunshine host</strong><small>LAN address, Tailscale IP, or hostname</small></span><input className="setting-input" value={store.settings.moonlightHost} onChange={(event) => onChange({ moonlightHost: event.target.value })} placeholder="100.x.x.x or gaming-pc" /></label>
          <label className="setting-row"><span><strong>HTTPS port</strong><small>Sunshine web / streaming port</small></span><input className="setting-input port-input" type="number" min="1" max="65535" value={store.settings.moonlightPort} onChange={(event) => onChange({ moonlightPort: Number(event.target.value) })} /></label>
          <p className="settings-note"><Shield size={14} /> Local/private hosts require <code>WISP_ALLOW_PRIVATE_IPS=true</code> on your Kasumi server.</p>
        </section>
        <section className="settings-panel game-presets-panel"><div className="settings-panel-heading"><span className="settings-icon"><Gamepad2 size={18} /></span><div><h2>Per-game presets</h2><p>Display and controller preferences for saved titles.</p></div></div>
          {store.games.length === 0 ? <p className="preset-empty">Add game links to your shelf to create per-game presets.</p> : store.games.map((game) => {
            const preset = store.presets[game.id] ?? { aspectRatio: "16:9" as const, zoom: 100, controllerProfile: "Default" };
            return <div className="preset-row" key={game.id}>
              <strong>{game.title}</strong>
              <label>Aspect <select value={preset.aspectRatio} onChange={(event) => onPresetChange(game.id, { aspectRatio: event.target.value as GamePreset["aspectRatio"] })}><option>16:9</option><option>21:9</option><option>4:3</option></select></label>
              <label>Zoom <input type="number" min="50" max="200" value={preset.zoom} onChange={(event) => onPresetChange(game.id, { zoom: Number(event.target.value) })} />%</label>
              <label>Controller <input className="profile-input" maxLength={32} value={preset.controllerProfile} onChange={(event) => onPresetChange(game.id, { controllerProfile: event.target.value })} /></label>
            </div>;
          })}
        </section>
      </div>
      <div className="settings-disclaimer"><Shield size={15} /><span>Account access and regional availability follow each provider’s terms. Kasumi stores your preferences in this browser.</span></div>
    </div>
  );
}
