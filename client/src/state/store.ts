export type Language = "en" | "ja";
export type GamePreset = {
  aspectRatio: "16:9" | "21:9" | "4:3";
  zoom: number;
  controllerProfile: string;
};
export type KasumiSettings = {
  language: Language;
  wispServerUrl: string;
  provider: string;
  moonlightHost: string;
  moonlightPort: number;
  deadzone: number;
  controllerLayout: "xbox" | "nintendo";
};
export type SavedGame = {
  id: string;
  title: string;
  url: string;
  serviceId: string;
};
export type KasumiStore = {
  favorites: string[];
  pinnedGames: string[];
  games: SavedGame[];
  recent: { id: string; playedAt: number; gameTitle?: string; gameId?: string }[];
  signedIn: Record<string, boolean>;
  presets: Record<string, GamePreset>;
  settings: KasumiSettings;
};

const storageKey = "kasumi-web-state-v1";

const initialState: KasumiStore = {
  favorites: ["xbox", "geforce"],
  pinnedGames: [],
  games: [],
  recent: [],
  signedIn: {},
  presets: {},
  settings: {
    language: "en",
    wispServerUrl: "",
    provider: "NVIDIA",
    moonlightHost: "",
    moonlightPort: 47989,
    deadzone: 0.15,
    controllerLayout: "xbox",
  },
};

export function loadStore(): KasumiStore {
  try {
    const stored = localStorage.getItem(storageKey);
    const defaultWispUrl = new URL(
      `${import.meta.env.BASE_URL}wisp/`,
      location.origin,
    );
    defaultWispUrl.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    if (!stored) {
      return {
        ...initialState,
        settings: { ...initialState.settings, wispServerUrl: defaultWispUrl.href },
      };
    }
    const parsed: Partial<KasumiStore> = JSON.parse(stored);
    return {
      ...initialState,
      ...parsed,
      settings: {
        ...initialState.settings,
        ...parsed.settings,
        wispServerUrl:
          parsed.settings?.wispServerUrl || defaultWispUrl.href,
      },
    };
  } catch (error) {
    console.warn("Could not read saved Kasumi settings:", error);
    return initialState;
  }
}

export function saveStore(store: KasumiStore): void {
  localStorage.setItem(storageKey, JSON.stringify(store));
}
