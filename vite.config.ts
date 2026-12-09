import { defineConfig, type Plugin } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { config as loadEnv } from "dotenv";
import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { transformSync } from "@babel/core";
import { allRoutes } from "./src/data/routes.ts";

loadEnv({ path: ".env.local" });

// Same extensions this repo actually ships under heavy/ — the Wasm demos,
// screenshots/showcase films, Excelsior pages, OG cards. Not a general-purpose
// static server; see heavyAssetsDevPlugin below.
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".pck": "application/octet-stream",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".m4a": "audio/mp4",
  ".vtt": "text/vtt; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

/**
 * Serves the top-level `heavy/` directory — the Wasm demos, project
 * screenshots/showcase films, Excelsior page scans and OG cards moved off
 * Vercel onto GitHub Pages (see src/lib/assetBase.ts) — under Vite dev/preview
 * ONLY when VITE_HEAVY_ASSET_BASE resolves same-origin (unset in prod, so this
 * middleware is a no-op there; set to "/" locally to develop without network).
 *
 * `heavy/` sits outside `public/` on purpose, so Vite's own static-asset
 * copy/serve never touches it — the whole point is that these 251 MB never
 * ride along with an ordinary build. This is the one place that deliberately
 * reaches back into it, and only for local dev.
 */
function heavyAssetsDevPlugin(): Plugin {
  const root = join(import.meta.dirname, "heavy");
  const sameOrigin = (process.env.VITE_HEAVY_ASSET_BASE ?? "") === "/";
  const handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!sameOrigin) return next();
    const url = (req.url ?? "").split("?")[0];
    const path = join(root, decodeURIComponent(url));
    if (!path.startsWith(root) || !existsSync(path) || !statSync(path).isFile()) return next();
    res.setHeader("content-type", MIME[extname(path).toLowerCase()] ?? "application/octet-stream");
    createReadStream(path).pipe(res);
  };
  return {
    name: "heavy-assets-dev",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

/**
 * Serves /api/chat during local dev with the same web-standard handler
 * that Vercel runs in production, so the chat widget works under `vite`
 * (and under Start's dev server, which doesn't natively serve api/) without
 * `vercel dev`. Requires GROQ_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY
 * in .env.local — without one, handleChat itself replies 503.
 */
function chatApiDevPlugin(): Plugin {
  return {
    name: "chat-api-dev",
    configureServer(server) {
      server.middlewares.use("/api/chat", async (req: IncomingMessage, res: ServerResponse) => {
        const { handleChat } = await server.ssrLoadModule("/api/_lib/chat-handler.ts");
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        // Forward the real request headers — the handler's origin allowlist and
        // rate limiter read `origin` / `x-forwarded-for`, so a stripped-down
        // header set would make dev behave nothing like production (and 403 the
        // dev chat, since a missing Origin is rejected).
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (typeof value === "string") headers.set(key, value);
          else if (Array.isArray(value)) for (const v of value) headers.append(key, v);
        }
        headers.set("content-type", "application/json");
        const request = new Request("http://localhost/api/chat", {
          method: req.method ?? "POST",
          headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        });
        const response: Response = await handleChat(request);
        res.statusCode = response.status;
        response.headers.forEach((value, key) => res.setHeader(key, value));
        if (response.body) {
          const reader = response.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(value);
          }
        }
        res.end();
      });
    },
  };
}

/** Serves a GET-only Edge handler during local dev — same web-standard
 * handler Vercel runs in production, no vercel dev needed. Simpler than
 * chatApiDevPlugin: these endpoints take no request body.
 *
 * Forwards the real request's headers and full URL (not a bare stand-in):
 * ops/pipeline/github-activity/spotify are now wrapped in guard.ts's origin
 * allowlist and rate limiter (see guard.ts, D2/D3), which read `origin` and
 * the client-IP headers — a stripped request would make dev behave nothing
 * like production, the same reason chatApiDevPlugin forwards headers below.
 * pipeline also reads its `?slug=` from the URL, which a bare `path` (no
 * query string) silently dropped. */
function edgeGetApiDevPlugin(path: string, modulePath: string, exportName: string): Plugin {
  return {
    name: `edge-get-api-dev:${path}`,
    configureServer(server) {
      server.middlewares.use(path, async (req: IncomingMessage, res: ServerResponse) => {
        const mod = await server.ssrLoadModule(modulePath);
        const handler = mod[exportName] as (r: Request) => Promise<Response>;
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (typeof value === "string") headers.set(key, value);
          else if (Array.isArray(value)) for (const v of value) headers.append(key, v);
        }
        const response = await handler(new Request(`http://localhost${req.url ?? path}`, { headers }));
        res.statusCode = response.status;
        response.headers.forEach((value, key) => res.setHeader(key, value));
        res.end(await response.text());
      });
    },
  };
}

/**
 * `vite preview` gzips the static assets it serves but hands back the SSR
 * document as identity, and production (Vercel) compresses both. So Lighthouse
 * CI was measuring a 207 KB homepage document that no real visitor has ever
 * received: 182 KB of phantom bytes, first on the critical path, ~885 ms of
 * invented FCP at the simulated 1.6 Mbit/s link. Measured CI FCP for `/` was
 * 5,559 ms against a real-world 356 ms.
 *
 * That gap is not harmless. It is what a perf budget gets calibrated against,
 * and a budget set to a measurement artifact catches nothing real.
 *
 * node:zlib, no new dependency. Preview only — it never touches dev or the
 * production build.
 */
function gzipPreviewHtmlPlugin(): Plugin {
  return {
    name: "gzip-preview-html",
    configurePreviewServer(server) {
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (!/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) return next();
        const writeHead = res.writeHead.bind(res);
        const write = res.write.bind(res);
        const end = res.end.bind(res);
        const chunks: Buffer[] = [];
        let compress = false;

        // A body chunk arrives as a string OR a Uint8Array, and a Uint8Array is
        // not a Buffer — Buffer.from(String(uint8array)) yields the literal text
        // "60,33,68,79,…", which is how the first version of this shipped a
        // 737 KB document of comma-separated byte numbers.
        const collect = (chunk: unknown) => {
          if (chunk == null || typeof chunk === "function") return;
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array));
        };

        // The decision has to be made HERE and nowhere later. writeHead() builds
        // the header block and flips res.headersSent immediately, so a
        // setHeader("content-encoding") from inside write() or end() throws
        // ERR_HTTP_HEADERS_SENT and the socket closes with an empty reply.
        res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
          // vite preview's own built-in compression (@polka/compression) already
          // gzips any text/html response over its 1024-byte threshold — which
          // covers every STATIC .html file (e.g. public/portfolio-app/index.html,
          // the Kotlin/Wasm twin's entry point), just not the streamed SSR
          // document this plugin exists for (its first chunk lands under the
          // threshold, so polka's own compression opts out and sets
          // content-encoding: identity rather than leaving it unset).
          // Compressing again here on top of polka's output nests two gzip
          // layers under one Content-Encoding header — a real browser decodes
          // once and renders the still-gzipped inner layer as garbage, which is
          // why the portfolio's live embed iframe loaded a byte soup instead of
          // the page and its Compose/Wasm build never even started (no #boot
          // element, no canvas — e2e/project-detail.spec.ts's "reveals" test
          // polled a page that had failed to parse). "identity" means polka
          // looked and chose not to compress, so it counts as uncompressed here.
          const existingEncoding = String(res.getHeader("content-encoding") ?? "identity");
          if (existingEncoding === "identity" && String(res.getHeader("content-type") ?? "").startsWith("text/html")) {
            compress = true;
            // The gzipped length is not known yet, so this goes out chunked.
            res.removeHeader("content-length");
            res.setHeader("content-encoding", "gzip");
            res.setHeader("vary", "accept-encoding");
          }
          return writeHead(...args);
        }) as typeof res.writeHead;

        res.write = ((chunk: Buffer, ...rest: never[]) => {
          if (!compress) return write(chunk, ...rest);
          collect(chunk);
          return true;
        }) as typeof res.write;

        res.end = ((chunk?: Buffer, ...rest: never[]) => {
          if (!compress) return end(chunk, ...rest);
          collect(chunk);
          // Buffered, not streamed, on purpose: one ~200 KB SSR document on a
          // local preview server. A single gzipSync is a lot less code than
          // re-piping the response through a transform, and nothing
          // production-facing runs this path.
          write(gzipSync(Buffer.concat(chunks)));
          return end();
        }) as typeof res.end;

        next();
      });
    },
  };
}

/**
 * Sets the report-only CSP header on the preview server, from the same
 * src/lib/csp.ts allowlist scripts/gen-csp.mjs writes into vercel.json for
 * production — so `npm run serve` (what e2e/csp.spec.ts drives) genuinely
 * carries the policy instead of nothing standing in for it locally.
 *
 * script-src has no 'unsafe-inline', so the header can't be decided until
 * the actual inline hydration <script> bytes for THIS response are known —
 * which means deferring writeHead (Node flips headersSent the instant it's
 * called) until the full body has been buffered, same technique as
 * gzipPreviewHtmlPlugin just above. Registered AFTER that plugin in the
 * plugins array so this one wraps outermost: it sees and hashes the raw
 * HTML, then hands off to gzip's own (already-wrapped) writeHead/write/end
 * to compress it — one buffering pass each, composed rather than duplicated.
 */
function cspPreviewPlugin(): Plugin {
  return {
    name: "csp-report-only-preview",
    async configurePreviewServer(server) {
      const { buildCspHeader, inlineScriptBodies } = await import("./src/lib/csp.ts");
      const { createHash } = await import("node:crypto");
      const { PERSON_LD, PROFILEPAGE_LD } = await import("./src/lib/structuredData.ts");
      // Also allow the root JSON-LD when a client-side head update inserts it.
      const globalScriptHashes = [
        createHash("sha256").update(JSON.stringify(PERSON_LD), "utf8").digest("base64"),
        createHash("sha256").update(JSON.stringify(PROFILEPAGE_LD), "utf8").digest("base64"),
      ];
      server.middlewares.use((_req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const writeHead = res.writeHead.bind(res);
        const write = res.write.bind(res);
        const end = res.end.bind(res);
        const chunks: Buffer[] = [];
        let headArgs: Parameters<typeof res.writeHead> | null = null;
        let html = false;

        const collect = (chunk: unknown) => {
          if (chunk == null || typeof chunk === "function") return;
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array));
        };

        res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
          html = String(res.getHeader("content-type") ?? "").startsWith("text/html");
          if (!html) return writeHead(...args);
          // Deferred, not forwarded: the header this response needs depends
          // on the body this call has no way to know yet.
          headArgs = args;
          return res;
        }) as typeof res.writeHead;

        res.write = ((chunk: Buffer, ...rest: never[]) => {
          if (!html) return write(chunk, ...rest);
          collect(chunk);
          return true;
        }) as typeof res.write;

        res.end = ((chunk?: Buffer, ...rest: never[]) => {
          if (!html) return end(chunk, ...rest);
          collect(chunk);
          const body = Buffer.concat(chunks).toString("utf8");
          const hashes = new Set<string>(globalScriptHashes);
          for (const script of inlineScriptBodies(body)) {
            hashes.add(createHash("sha256").update(script, "utf8").digest("base64"));
          }
          res.setHeader("Content-Security-Policy-Report-Only", buildCspHeader([...hashes]));
          if (headArgs) writeHead(...headArgs);
          write(Buffer.from(body, "utf8"));
          return end();
        }) as typeof res.end;

        next();
      });
    },
  };
}

// React Compiler 1.0 runs through the rolldown->babel bridge, since
// @vitejs/plugin-react v6 moved its own JSX transform off Babel onto oxc.
// @rolldown/plugin-babel declares itself `enforce: "pre"`, so it always runs
// ahead of viteReact()'s oxc transform regardless of array position here.
/**
 * @tanstack/start-plugin-core 1.173 extracts every `<Hydrate split>` child into
 * its own `?tss-hydrate=` chunk but leaves the parent module's now-unused
 * `import` of that child's component in place. Our src modules are not marked
 * side-effect-free, so rolldown keeps those imports, and the heavy modules
 * (three.js scene, PlayRoom, tldraw) land in the client entry's static graph:
 * eager JS on "/" grew from 1.15 MB to 3.7 MB. This drops the
 * orphaned specifiers from our own src modules in the client build only. src is
 * `noUnusedLocals`-clean, so an unused specifier here can only be one a
 * transform orphaned.
 */
function dropOrphanedHydrateImports(): Plugin {
  return {
    name: "cv:drop-orphaned-hydrate-imports",
    transform(code, id) {
      if (this.environment?.name !== "client") return null;
      // Route files are split into `?tsr-shared` / `?tsr-split` variants that do
      // not carry the Hydrate text themselves but inherit its orphaned imports.
      const file = id.split("?")[0];
      if (!file.includes("/src/") || !/\.tsx?$/.test(file)) return null;
      const result = transformSync(code, {
        filename: file,
        configFile: false,
        babelrc: false,
        sourceMaps: true,
        parserOpts: { plugins: ["jsx", "typescript"] },
        plugins: [
          () => ({
            visitor: {
              ImportDeclaration(path) {
                if (path.node.specifiers.length === 0 || path.node.importKind === "type") return;
                for (const spec of path.get("specifiers")) {
                  const binding = path.scope.getBinding(spec.node.local.name);
                  if (binding && !binding.referenced) spec.remove();
                }
                if (path.node.specifiers.length === 0) path.remove();
              },
            },
          }),
        ],
      });
      return result?.code ? { code: result.code, map: result.map as never } : null;
    },
  };
}

export default defineConfig(async () => ({
  server: { port: 5173 },
  // Emits dist/client/.vite/manifest.json — the only way to know which chunks
  // a given route's entry actually imports, rather than guessing from
  // filenames in dist/client/assets. scripts/check-budget.mjs reads it too:
  // without this flag Vite never writes it, and there is no other artifact
  // anywhere in the build that names which chunk belongs to which entry.
  build: {
    manifest: true,
    rollupOptions: {
      // satellite.js@7.1.0 re-exports its Emscripten WASM/pthreads runtime
      // (`export * from './wasm/index.js'` in dist/index.js) alongside the
      // plain-JS SGP4 math src/lib/satellites.ts actually imports. Nothing in
      // this app ever calls the WASM path, but satellite.js ships no
      // "sideEffects": false, so rolldown can't prove that branch dead and
      // walks into wasm-build/pthreads-release/index.js — Emscripten's own
      // `new Worker(new URL(...))` bootstrap for its pthreads pool, which
      // fails to bundle as a worker (top-level await isn't legal in the
      // default iife worker format). Externalizing the wasm subtree stops
      // rolldown from ever parsing it; none of our named imports resolve
      // through it (they come from transforms.js/sun.js/shadow.js/io.js/
      // propagation.js), so nothing in the shipped bundle references this
      // specifier at runtime.
      external: (id: string) => /satellite\.js\/(dist\/wasm|wasm-build)\//.test(id),
      output: {
        // Rollup's automatic chunking merges modules reached by the exact
        // same SET of importing routes into one physical chunk — which is
        // why splitting src/data/profile.ts into separate files (arch-L15)
        // wasn't sufficient on its own. src/data/profile/projects.ts (the
        // heavy per-project case-study/screenshot/video registry) is read
        // globally, on every route, by SiteFooter/CommandPalette/App.tsx's
        // `project.detail` truthiness check — so without this, every OTHER
        // profile submodule that happens to share that same "read on every
        // route" set (core.ts, projectCards.ts, openSource.ts, cardMedia.ts)
        // gets merged into ONE chunk WITH it, and /hire and /resume (which
        // import only the light projectCards.ts, never projects.ts) paid for
        // the heavy one anyway. Forcing it into its own chunk here is the
        // narrow fix; decoupling those three files' own import from
        // `projects` to `projectCards` (they only need slug/name/detail-
        // exists, never the heavy fields) is the fuller one and out of this
        // lane's file scope — see this change's final report.
        manualChunks(id: string) {
          // data/surfaces.ts is a genuinely light, EVERY-route module (rooms.tsx,
          // CommandPalette and Launcher all read it, mounted from __root.tsx on
          // every page) that also happens to be profile/projects.ts's own
          // dependency (the portfolio case study used to read surfaces.length).
          // Without forcing it apart, the whole surfaces.ts -> labs.ts ->
          // excelsior.ts chain got swept into the profile-projects-heavy bucket
          // below, so every route paid for the full project registry too
          // (e2e/spine-payload.spec.ts: /chess, /terminal, /weeb, /hire all
          // cold-loaded it via rooms.tsx, which never touches project data).
          // data/careerOpsUpstream.ts needs the same isolation one hop further
          // in: labs.ts reads its `providerCount` specifically to avoid a
          // profile.ts dependency (see labs.ts's own comment), but profile/
          // projects.ts reads it too — so leaving it unforced let it get swept
          // into profile-projects-heavy right back, and surfaces-registry
          // (via labs.ts) inherited that edge straight back to the chunk this
          // whole split exists to keep off every route.
          if (id.includes("/src/data/surfaces.ts")) return "surfaces-registry";
          if (id.includes("/src/data/careerOpsUpstream.ts")) return "career-ops-upstream-registry";
          // Same one-hop-further leak as careerOpsUpstream.ts above: excelsior.ts
          // (part of the surfaces.ts chain) and profile/projects.ts both read
          // this foundational, import-free helper, so leaving it unforced let
          // it get swept into profile-projects-heavy and handed surfaces-
          // registry an edge straight back to it.
          if (id.includes("/src/lib/assetBase.ts")) return "asset-base-registry";
          // Same shape a third time: projectCards.ts (the deliberately LIGHT
          // card-list projection /hire, /resume, ChatWidgets.tsx and
          // Terminal.tsx all read) shares projectStats.ts and lib/
          // projectStatLine.ts with profile/projects.ts itself. Forcing THOSE
          // two apart directly didn't stick — Rollup kept folding them back
          // into profile-projects-heavy — but forcing projectCards.ts itself
          // into its own named chunk gave it a home to be inlined into
          // instead, breaking the edge every one of its every-route consumers
          // was inheriting.
          if (id.includes("/src/data/profile/projectCards.ts")) return "profile-project-cards";
          // Fourth hop: data/facets.ts (the anomaly-rail chronology registry,
          // read by AnomalyRail.tsx — mounted eagerly from __root.tsx on every
          // route) imports data/writing.ts for its own entries, and profile/
          // projects.ts's "the-loopdown" case study reads writing.ts too (real
          // derived prose — lessons/series/archive counts and rank claims —
          // not a one-line count, so unlike surfaces.length above this one
          // isn't a literal-and-a-test fix). Forcing writing.ts apart directly
          // didn't stick either; forcing facets.ts into its own named chunk,
          // same trick as projectCards.ts, did.
          if (id.includes("/src/data/facets.ts")) return "facets-registry";
          // writing.ts/writingMeta.ts/connections.ts: the same fourth-hop
          // shape one level further out — facets.ts's own isolation above
          // only clears facets.ts's route to writing.ts; connections.ts
          // (Terminal.tsx, FieldNotes.tsx, ProjectDetail.tsx) and
          // writingMeta.ts (CommandPalette.tsx, eager from __root.tsx) each
          // reach writing.ts independently and needed the same forcing.
          if (id.includes("/src/data/writing.ts")) return "writing-registry";
          if (id.includes("/src/data/writingMeta.ts")) return "writing-meta-registry";
          if (id.includes("/src/data/connections.ts")) return "connections-registry";
          if (id.includes("/src/data/profile/projects.ts")) return "profile-projects-heavy";
          // store.ts (141 KB, gen-store.mjs's full Play Store fleet listing)
          // ends in a 13-line `fleetStats` summary object openSource.ts reads
          // for one recentGrowth line — same "whole module for one small
          // export" shape as projects.ts above, just in a file this change
          // does not own (see final report: out of scope to slim further).
          if (id.includes("/src/data/store.ts")) return "store-fleet-heavy";
          // The "fuller fix" the comment above named as out of scope, applied
          // narrowly the same way: openSource.ts (needs store.ts's fleetStats)
          // and skills.ts (needs the full `projects` for its own project-
          // stack word-matching) were the two remaining profile/ submodules
          // still landing in the SAME auto-merged bucket as core.ts/
          // projectCards.ts (every route that reads `profile.name` shares
          // that chunk) purely because Rollup's "same importer set" heuristic
          // doesn't know their heavy imports are unused by most of that set.
          // e2e/spine-payload.spec.ts caught it: /chess, /terminal, /weeb and
          // /hire were still fetching profile-projects-heavy + store-fleet-
          // heavy through that shared bucket after Terminal.tsx (this wave's
          // one direct consumer) stopped needing them itself. Forcing these
          // two into their own chunks, same as projects.ts/store.ts above,
          // keeps that shared bucket light for every route that doesn't
          // render skills/foundation/open-source content (only /terminal and
          // /resume do; both already lazy-load or isolate the rest of their
          // heavy needs).
          if (id.includes("/src/data/profile/openSource.ts")) return "profile-open-source-heavy";
          if (id.includes("/src/data/profile/skills.ts")) return "profile-skills-heavy";
        },
      },
    },
  },
  plugins: [
    // tanstackStart() must come before viteReact() — this ordering is called
    // out explicitly in @tanstack/react-start's own bundled setup docs.
    // Unlike the plan's draft, this version of Start doesn't take a
    // `customViteReactPlugin` option (no such option exists on
    // TanStackStartViteInputConfig) — it never bundles its own React plugin;
    // it just requires *some* React-Refresh-compatible plugin (viteReact()
    // below) to be present so `/@react-refresh` resolves in dev.
    // Native to this plugin version (TanStackStartViteInputConfig#importProtection):
    // turns "a client-only lib slipped into the SSR bundle" from a runtime
    // `ReferenceError: document is not defined` in production (leaflet in
    // SignalLab, playhtml in PlayRoom) into a build-time failure naming the
    // file and specifier. React.lazy() alone does not keep a module off the
    // SSR server, so this has to be enforced here, not at the call site.
    //
    // `server`, not `client`: getImportProtectionRulesForEnvironment (Start's
    // own adapterUtils.js) applies compiledRules.client while building the
    // CLIENT bundle and compiledRules.server while building the SSR bundle —
    // so `client.specifiers` here would deny these libs FROM the browser
    // bundle, breaking every legitimate client-only 3D/map/canvas room
    // (confirmed: with `client`, the build failed on Starmap.tsx's real,
    // already-client-only `@react-three/postprocessing` import). `server`
    // is what keeps them out of the SSR path these libs actually crash.
    tanstackStart({
      router: { routeFileIgnorePattern: "\\.test\\.tsx?$" },
      importProtection: {
        behavior: "error",
        server: { specifiers: ["leaflet", "tldraw", "@playhtml/react", "playhtml", "three", "@react-three/*"] },
      },
      // Every loader on every route reads only build-time src/data (no
      // cookie, header or session anywhere under src/routes), so the one
      // dynamic api/ssr.mjs function fronting all of them was a total-site
      // SPOF for what is, in truth, static content. `pages` is `allRoutes`
      // verbatim — src/data/routes.ts, the same list scripts/gen-sitemap.mjs
      // and e2e/a11y.spec.ts's ROUTES read — so a slug added to either
      // reading corpus is prerendered and sitemapped together, never one
      // without the other.
      //
      // Both auto-discovery paths are OFF on purpose. `autoStaticPathsDiscovery`
      // would add every param-less file route from the router's own static
      // analysis; `crawlLinks` (on by default) would follow <a href> on each
      // rendered page and prerender whatever it finds. Either makes the
      // prerendered set a function of page content instead of `allRoutes`,
      // which is exactly the drift this change exists to close — e2e's
      // prerender-coverage test asserts dist/client's page set equals
      // public/sitemap.xml's <loc> set, and that equality only holds when
      // both sides are the same array.
      pages: allRoutes.map((path) => ({ path })),
      prerender: {
        enabled: true,
        failOnError: true,
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
      },
    }),
    dropOrphanedHydrateImports(),
    viteReact(),
    await babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    // Registered last but its /api/chat middleware is still installed as a
    // Vite "pre" middleware (configureServer doesn't return a post-hook),
    // so it runs ahead of Start's own catch-all SSR handler — same ordering
    // that let this plugin work before the migration.
    chatApiDevPlugin(),
    edgeGetApiDevPlugin("/api/spotify", "/api/_lib/spotify-handler.ts", "handleSpotify"),
    edgeGetApiDevPlugin("/api/github-activity", "/api/_lib/github-activity-handler.ts", "handleGithubActivity"),
    // Was missing entirely despite smoke.spec.ts's EXPECTED_404 comment
    // claiming it was "wired into vite.config.ts... exactly like /api/ops" —
    // it wasn't. Added so /api/pipeline's guard (origin allowlist + rate
    // limit) is exercised under dev the same way the other three are.
    edgeGetApiDevPlugin("/api/pipeline", "/api/_lib/pipeline-handler.ts", "handlePipeline"),
    // /ops's control tower. Without this the board is only ever testable
    // against production, which is the wrong way round for a page whose whole
    // subject is noticing failure early.
    edgeGetApiDevPlugin("/api/ops", "/api/_lib/ops-handler.ts", "handleOps"),
    // Makes `vite preview` (what Lighthouse CI measures) send the SSR document
    // compressed, the way production does.
    gzipPreviewHtmlPlugin(),
    // Registered AFTER gzip on purpose — see cspPreviewPlugin's own docstring
    // for why the ordering is load-bearing, not incidental.
    cspPreviewPlugin(),
    heavyAssetsDevPlugin(),
  ],
}));
