declare module "@mercuryworkshop/wisp-js/server" {
  export const server: {
    routeRequest(
      request: import("node:http").IncomingMessage,
      socket: import("node:stream").Duplex,
      head: Buffer,
    ): void;
    options: {
      hostname_whitelist: RegExp[] | null;
      allow_private_ips: boolean;
      allow_loopback_ips: boolean;
      allow_direct_ip: boolean;
    };
  };
}
