import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import type { Connect, Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import { searchMusicBrainz } from "./src/lib/musicbrainz.js";
import { searchPublicReleases } from "./src/lib/releases.js";

function handleJsonRoute(
  handler: (params: URLSearchParams) => Promise<unknown>,
  errorLabel: string,
) {
  return async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    if (request.method !== "GET") {
      response.statusCode = 405;
      response.end(JSON.stringify({ error: "Method not allowed." }));
      return;
    }

    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      const result = await handler(url.searchParams);
      response.statusCode = 200;
      response.end(JSON.stringify(result));
    } catch (error) {
      const message = error instanceof Error ? error.message : `${errorLabel} failed.`;
      console.error(`${errorLabel} failed:`, error);
      response.statusCode = message.includes("must be") ? 400 : 502;
      response.end(JSON.stringify({ error: message }));
    }
  };
}

function attachApiMiddleware(middlewares: Connect.Server) {
  middlewares.use("/api/artists", handleJsonRoute((params) => searchMusicBrainz(params), "MusicBrainz artist search"));
  middlewares.use("/api/releases", handleJsonRoute((params) => searchPublicReleases(params), "Public release search"));
}

function localSearchApi(): Plugin {
  return {
    name: "local-search-api",
    configureServer(server) {
      attachApiMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachApiMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), localSearchApi()],
});
