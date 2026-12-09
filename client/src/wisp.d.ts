declare module "@mercuryworkshop/wisp-js/client" {
  export const client: {
    ClientConnection: new (url: string) => {
      onopen: (() => void) | null;
      onerror: (() => void) | null;
      onclose: (() => void) | null;
      close(): void;
    };
  };
}
