/**
 * ONE typed, node-importable registry of every generator in this repo.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────
 * Before this file, the same 28 generators were enumerated by hand in THREE
 * places, in three different orders, and nothing cross-checked that a
 * generator added to one was added to the others:
 *
 *   - package.json's prebuild/predev: a 15-link `&&` chain (identical for
 *     both scripts).
 *   - refresh.mjs's STEPS: 18 entries, a different subset, a different order.
 *   - check-generated.mjs's DETERMINISTIC: 8 entries, a third order, whose
 *     own comment claimed it "mirrors prebuild's order" — it does not (see
 *     the ops/archive-text edge below).
 *
 * That disagreement is the mechanism behind three incidents this repo has
 * postmortemed: an 8-day silent skip in the `&&` chain (one dead generator
 * fifth in line silenced the thirteen after it), a 29-day-stale chessDeep.ts
 * (its generator sat 17th in a list nothing enforced), and 159 Kotlin compile
 * errors past two green CIs (gen-kotlin-data.mjs read stale corpora because
 * its real inputs were never declared anywhere, just implied by list order).
 *
 * ── THE MODEL ────────────────────────────────────────────────────────────
 * Every node declares its real inputs and outputs (repo-relative paths). Run
 * order within a stage is a topological sort over those — a producer that
 * writes a file a consumer reads always runs first — with each node's
 * declared `stages[stage]` position used only to break ties between nodes
 * with no ordering relationship, so the result is deterministic and reads
 * the same as today's known-good order. This is not a parallel runner
 * (refresh.mjs's own docstring already explains why not) — it is one
 * correct order instead of three disagreeing ones.
 *
 * package.json's prebuild/predev, refresh.mjs's STEPS and
 * check-generated.mjs's DETERMINISTIC all derive from this file now (see
 * BUILD_CHAIN / REFRESH_STEPS / CHECK_DETERMINISTIC below and their use
 * sites). Adding a generator means adding ONE node here — every consumer
 * picks it up automatically, and scripts/generators.test.mjs fails the build
 * if a script exists with no node, if a node names a script that doesn't
 * exist, or if a banner-carrying generated file isn't a declared output.
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Safe to import a .ts file from a .mjs script: every generator in this repo
// already does it (e.g. gen-ops.mjs imports freshnessSla.ts directly), Node's
// native TypeScript support erases the annotations at load time, and
// scripts/ is outside tsconfig.app.json's `include` so tsc -b never sees this
// file. The reverse (a .ts file importing an .mjs one) is NOT proven safe
// here — tsconfig has no `allowJs` — so freshnessSla.ts stays the source of
// the SLA table and this file reads FROM it, never the other way round.
import { SLA_DAYS } from "../src/data/freshnessSla.ts";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @typedef {"local"|"network"|"private-env"|"sibling"} GeneratorKind
 * - local: no network call, no required env var, no sibling repo.
 * - network: makes a live outbound fetch (GitHub, chess.com/lichess, the Play
 *   Store, Internet Archive, Cartesia) as part of a normal run.
 * - private-env: refuses to run at all without an env var pointing at a
 *   private checkout (gen-store-flavours.mjs and SHELF_*_REPO).
 * - sibling: reads and/or writes another repo checked out beside this one
 *   (../cv-siddharth-kmp, ../../Android, ../../KMP), degrading to "keep the
 *   committed figures" when that repo is absent rather than failing.
 *
 * @typedef {Object} GeneratorNode
 * @property {string} id
 * @property {string} script - filename under scripts/
 * @property {string|null} npmName - the package.json script key that runs
 *   it, or null for the manual/occasional scripts the README already
 *   documents as having no alias (gen-store-archive/siblings/flavours,
 *   gen-excelsior — see check-generated.mjs's own comment on gen-excelsior).
 *   gen-loopdown-art has an alias (gen:loopdown-art) and runs in the refresh
 *   stage (P1-wire).
 * @property {GeneratorKind} kind
 * @property {string[]} inputs - repo-relative paths (or repo-relative paths
 *   inside a sibling checkout) this reads that ANOTHER node produces. Only
 *   real cross-generator dependencies are listed here, not every file a
 *   script happens to import — a static, hand-authored source file is not a
 *   generator, so it does not create an ordering edge.
 * @property {string[]} outputs - repo-relative paths this writes. A
 *   banner-carrying generated file must appear in exactly one node's
 *   outputs (asserted by generators.test.mjs).
 * @property {Partial<Record<"build"|"refresh"|"check", number>>} stages -
 *   which pipeline(s) include this node today, and its tie-break position
 *   within each: "build" feeds package.json's prebuild/predev (identical
 *   chains), "refresh" feeds refresh.mjs's STEPS, "check" feeds
 *   check-generated.mjs's DETERMINISTIC. Absent from all three: a
 *   manual/occasional script, run by hand only.
 * @property {number} [slaDays] - folded in from freshnessSla.ts's SLA_DAYS
 *   for the one node whose primary output carries a non-default freshness
 *   ceiling. Anything stamped but absent here gets freshnessSla.ts's
 *   MAX_AGE_DAYS default (45) — see slaFor() there, which this does not
 *   replace.
 */

/** @type {GeneratorNode[]} */
export const GENERATORS = [
  { id: "galleries", script: "gen-galleries.mjs", npmName: "gen:galleries", kind: "local",
    inputs: [], outputs: ["src/data/galleries.ts"], stages: { build: 1, refresh: 5, check: 1 } },
  { id: "compare-sets", script: "gen-compare-sets.mjs", npmName: "gen:compare", kind: "local",
    inputs: [], outputs: ["src/data/compareSets.ts"], stages: { build: 2, check: 2 } },
  // kind was "local" until this change: it unconditionally fetches
  // the-loopdown's registry.json off raw.githubusercontent.com (see
  // fetchWithTimeout in gen-loopdown.mjs) — the exact live-fetch-in-prebuild
  // shape F3 names for gen-anthology. Same fix: network kind, refresh only.
  // check REMOVED by the freshness-pipelines lane: writing.ts now carries a
  // wall-clock writingGeneratedAt (MUST_BE_STAMPED needs a real date, not a
  // value derived from committed bytes), and check-generated.mjs re-runs
  // every DETERMINISTIC node against LIVE data on every PR with no prior
  // `npm run refresh` — a wall-clock stamp there would disagree with the
  // committed file on every single day after the commit, on content that
  // never changed. Exactly the failure class check-generated.mjs's own
  // header comment documents for gen-ops.mjs's opsGeneratedAt. This node was
  // "network" kind and in DETERMINISTIC at the same time even before this
  // lane, which check-generated.mjs's own docstring says should not happen;
  // this fixes that inconsistency rather than adding a second instance of it.
  { id: "loopdown", script: "gen-loopdown.mjs", npmName: "gen:loopdown", kind: "network",
    inputs: [], outputs: ["src/data/writing.ts"], stages: { refresh: 7 } },
  // Manual/occasional, same posture as gen-starfield.mjs and gen-globe-earth.mjs
  // below: 3.39 MB of committed webp over the-loopdown's raw.githubusercontent.com
  // (M38), never re-encoded from anything in this repo. Exits 0 on any failure
  // and keeps whatever heavy/loopdown/ and loopdownArt.ts already have (its own
  // header explains why that is the one deliberate difference from loopdown and
  // anthology just above, which exit 1). Runs in the refresh stage now (P1-wire,
  // M22): loopdownArt.ts already carries its own generatedAt stamp, so
  // check-freshness.mjs watches it automatically once it lands on a scheduled run.
  { id: "loopdown-art", script: "gen-loopdown-art.mjs", npmName: "gen:loopdown-art", kind: "network",
    inputs: [], outputs: ["src/data/loopdownArt.ts"], stages: { refresh: 29 } },
  // check REMOVED for the same reason as loopdown just above: anthology.ts now
  // carries a wall-clock generatedAt.
  { id: "anthology", script: "gen-anthology.mjs", npmName: "gen:anthology", kind: "network",
    inputs: [], outputs: ["src/data/anthology.ts"], stages: { refresh: 8 } },
  { id: "timeline", script: "gen-timeline.mjs", npmName: "gen:timeline", kind: "network",
    inputs: [], outputs: ["src/data/timeline.ts"], stages: { refresh: 9 } },
  // Re-shapes the already-committed timeline.ts (itself excluded from check
  // because ITS OWN sources are live); this one is not, so it belongs there.
  { id: "lanes", script: "gen-lanes.mjs", npmName: "gen:lanes", kind: "local",
    inputs: ["src/data/timeline.ts"], outputs: ["src/data/lanes.ts"], stages: { build: 8, refresh: 21, check: 6 } },
  // git log against THIS repo — no network, no sibling checkout — but bytes
  // change on every real commit, so it is NOT in the check-generated
  // deterministic set (same rule as the "git commit counts" note elsewhere
  // in this file); its own staleness is bounded by freshnessSla.ts instead.
  { id: "history", script: "gen-history.mjs", npmName: "gen:history", kind: "local",
    inputs: [], outputs: ["src/data/history.ts"], stages: { refresh: 22 } },
  { id: "feed", script: "gen-feed.mjs", npmName: "gen:feed", kind: "local",
    inputs: ["src/data/writing.ts"], outputs: ["public/feed.xml"], stages: { build: 6, refresh: 10 } },
  { id: "anthology-feed", script: "gen-anthology-feed.mjs", npmName: "gen:anthology-feed", kind: "local",
    inputs: ["src/data/anthology.ts"], outputs: ["public/anthology.xml"], stages: { build: 7 } },
  // kind is "local" (no network, no env, no sibling) but it stamps
  // `new Date().toISOString().slice(0,10)` into every <lastmod> on every
  // run, content-identical or not (F7's "9 modified files" bug: the sitemap
  // was one of them). "local" is not the same claim as "byte-deterministic"
  // — see check-generated.mjs's own DETERMINISTIC rule, which already
  // excludes this for the same reason. Build stage needs that same
  // exclusion: refresh only, output committed, degrades visibly (its own
  // <lastmod> ages) rather than lying with a fresh stamp on every deploy.
  // Now reads src/data/routes.ts, which reads anthology.ts and archiveText.ts
  // (arch-L8: the ~68 /read/$slug pages joined the sitemap) — both generator
  // outputs, so they're real ordering edges now, not just hand-authored data.
  { id: "sitemap", script: "gen-sitemap.mjs", npmName: "gen:sitemap", kind: "local",
    inputs: ["src/data/anthology.ts", "src/data/archiveText.ts"], outputs: ["public/sitemap.xml"], stages: { refresh: 11 } },
  { id: "system-prompt", script: "gen-system-prompt.mjs", npmName: "gen:system-prompt", kind: "local",
    inputs: ["src/data/writing.ts", "src/data/chess.ts"],
    outputs: ["api/_lib/system-prompt.ts", "api/_lib/jd-prompt.ts", "public/llms.txt", "public/llms-full.txt"], stages: { build: 9, refresh: 17 } },
  // Same now-restamping shape as sitemap above (`generatedAt: new
  // Date().toISOString()` unconditionally), plus a real undeclared input:
  // it dynamically imports src/data/timeline.ts for month/lane data, so it
  // must run after timeline in whichever stage it's in — declared here
  // rather than left implied by list position. Refresh only.
  { id: "world-plate", script: "gen-world-plate.mjs", npmName: "gen:world-plate", kind: "local",
    inputs: ["src/data/timeline.ts"],
    outputs: ["src/world/corridorPlate.ts", "heavy/p/world/corridor.png"], stages: { refresh: 19 } },
  // refresh added by the freshness-pipelines lane: repo-stats only reads the
  // Compose twin (../cv-siddharth-kmp), which refresh-media.yml already
  // checks out for check:generated — it had no refresh entry purely because
  // nobody had wired it, not because the sibling it needs was ever missing.
  { id: "repo-stats", script: "gen-repo-stats.mjs", npmName: "gen:repo-stats", kind: "sibling",
    inputs: [], outputs: ["src/data/repoStats.ts"], stages: { refresh: 25, check: 5 } },
  { id: "ops", script: "gen-ops.mjs", npmName: "gen:ops", kind: "sibling",
    // evidence.ts added by the arch-L14 lane: gen-ops.mjs's second output,
    // a straight map over THIS array (every node, automated or not) — so a
    // generator added anywhere above appears on /ops with no edit to the
    // writer. Deterministic (no wall-clock stamp), so it stays in check:3
    // alongside ops.ts.
    inputs: [], outputs: ["src/data/ops.ts", "src/data/generated/evidence.ts"], stages: { refresh: 18, check: 3 } },
  // Sibling kind (scans ../../Android, ../../KMP checkouts) AND a now-stamp
  // (`generatedAt: new Date().toISOString().slice(0,10)`) — refresh only on
  // both counts. Had no refresh entry at all before this change (build was its
  // only automated path), so removing build without adding refresh would
  // have made it purely manual; it keeps its committed output current here.
  { id: "system-graph", script: "gen-system-graph.mjs", npmName: "gen:system-graph", kind: "sibling",
    inputs: [], outputs: ["src/data/systemGraph.ts", "src/data/storyMap.ts"], stages: { refresh: 20 } },
  { id: "kotlin-data", script: "gen-kotlin-data.mjs", npmName: "gen:kotlin", kind: "sibling",
    // The cross-repo emitter: reads the corpora every generator above it
    // writes, then translates them into the Kotlin the Compose twin reads.
    // Running it before any one of these means it emits Kotlin from a stale
    // source — the exact failure check-generated.mjs exists to catch.
    inputs: [
      "src/data/store.ts", "src/data/weeb.ts", "src/data/writing.ts", "src/data/anthology.ts",
      "src/data/ops.ts", "src/data/archiveText.ts", "src/data/chess.ts", "src/data/storyMap.ts",
      "src/data/projectStats.ts", "src/data/careerOpsUpstream.ts", "src/data/galleries.ts",
    ],
    outputs: [
      "../cv-siddharth-kmp/cmp-shared/src/composeMain/kotlin/com/siddharth/cv/shared/data/generated/*.kt",
      // Committed HERE, not beside the .kt files — this repo has no push
      // access to cv-siddharth-kmp, so a guard living only in that ephemeral
      // checkout would never survive between CI runs to diff against.
      "scripts/kotlin-field-contract.json",
    ],
    // refresh stage added by arch-L12: this had NO automated write-back path
    // at all (F4) — only check:generated's byte-diff ever exercised it, and
    // only on a machine with the twin already checked out. refresh-twin.yml
    // is the one CI job with the sibling present, so this is what actually
    // runs it on the weekly cron; refresh-media.yml has no KMP checkout and
    // gracefully skips it, same as every other sibling-kind node there today.
    stages: { refresh: 23, check: 8 } },
  // Repo/commit read from each app's own sibling checkout (`git remote
  // get-url origin` + `rev-parse HEAD`, never hand-typed) — same graceful
  // skip as the other sibling nodes above. NOT in the check stage: unlike
  // kotlin-data's cross-repo byte-diff, this reads a live sibling HEAD as an
  // input, so two runs on different days legitimately disagree exactly as
  // gen-ops/gen-repo-stats/gen-system-graph already do.
  { id: "app-manifests", script: "gen-app-manifests.mjs", npmName: "gen:app-manifests", kind: "sibling",
    inputs: [], outputs: [
      "heavy/gaddi-app/build-manifest.json", "heavy/doori-app/build-manifest.json",
      "heavy/paymentslab-app/build-manifest.json", "heavy/portfolio-app/build-manifest.json",
      "heavy/stutter-app/build-manifest.json",
    ],
    stages: { refresh: 24 } },
  { id: "providers", script: "gen-providers.mjs", npmName: "gen:providers", kind: "sibling",
    inputs: [], outputs: ["src/data/providers.ts"], stages: { refresh: 27 } },
  { id: "images", script: "gen-images.mjs", npmName: "gen:images", kind: "local",
    inputs: [], outputs: ["public/**/*.avif", "public/**/*.webp", "public/**/*.mp4"], stages: { build: 15, refresh: 6 } },
  // Deterministic local node (content-hash stamp, not wall-clock — see its
  // own header comment): every input is a committed file (profile/core.ts,
  // routes.ts, projectStats.ts, store.ts), so it belongs in build+check like
  // the other byte-deterministic local nodes (e.g. compare-sets).
  { id: "agent-context", script: "gen-agent-context.mjs", npmName: "gen:agent-context", kind: "local",
    inputs: ["src/data/profile/core.ts", "src/data/routes.ts", "src/data/projectStats.ts", "src/data/store.ts"],
    outputs: ["public/agent-context.json"], stages: { build: 16, refresh: 28, check: 9 } },

  { id: "sync-media", script: "sync-project-media.mjs", npmName: "sync:media", kind: "network",
    inputs: [], outputs: ["public/projects/**"], stages: { refresh: 1 } },
  { id: "showcase", script: "rebuild-showcase.mjs", npmName: "showcase", kind: "network",
    inputs: [], outputs: ["public/projects/*/showcase/**"], stages: { refresh: 2 } },
  { id: "project-stats", script: "gen-project-stats.mjs", npmName: "gen:stats", kind: "network",
    inputs: [], outputs: ["src/data/projectStats.ts", "src/data/kmpGraph.ts"], stages: { refresh: 3 } },
  { id: "candidai-stats", script: "gen-candidai-stats.mjs", npmName: "gen:candidai", kind: "network",
    // Partial rewrite, not a fresh banner-carrying file: it splices one
    // updated number into four otherwise hand-authored files. profile.ts
    // itself is a re-export barrel post-arch-L15 — the prose these numbers
    // actually live in moved to profile/projects.ts and profile/openSource.ts.
    inputs: [],
    outputs: ["src/data/profile/projects.ts", "src/data/profile/openSource.ts", "src/data/profile/projectCards.ts", "src/labs/FanoutLab.tsx", "src/data/careerOpsUpstream.ts"],
    stages: { refresh: 4 } },
  { id: "oss-stats", script: "gen-oss-stats.mjs", npmName: "gen:oss-stats", kind: "network",
    // Measures merged/open/closed PR counts via `gh pr list`, not the search
    // API (career-ops rename trap). Never fails the build on missing gh/auth.
    inputs: [],
    outputs: ["src/data/careerOpsUpstream.ts", "src/data/profile/openSource.ts"],
    stages: { refresh: 4 } },
  { id: "project-heroes", script: "gen-project-heroes.mjs", npmName: "gen:heroes", kind: "local",
    inputs: [], outputs: ["public/projects/_heroes/*.png"], stages: { refresh: 12 } },
  { id: "og", script: "gen-og.mjs", npmName: "gen:og", kind: "local",
    inputs: ["src/data/writing.ts"], outputs: ["public/projects/*/og.png", "public/og-image.png"], stages: { refresh: 13 } },
  { id: "weeb", script: "gen-weeb.mjs", npmName: "gen:weeb", kind: "network",
    inputs: [], outputs: ["src/data/weeb.ts", "src/data/weebTitles.ts"], stages: { refresh: 14 } },
  { id: "chess-stats", script: "gen-chess-stats.mjs", npmName: "gen:chess", kind: "network",
    inputs: [], outputs: ["src/data/chess.ts", "public/chess/corpus.json", ".chess-cache/lichess-games.json"],
    stages: { refresh: 15 } },
  { id: "chess-deep", script: "gen-chess-deep.mjs", npmName: "gen:chess-deep", kind: "local",
    // Reads the gitignored lichess cache gen-chess-stats.mjs writes, not a
    // committed file — a real dependency its own header comment names.
    inputs: [".chess-cache/lichess-games.json"], outputs: ["src/data/chessDeep.ts"], stages: { refresh: 16 } },

  // check REMOVED, refresh ADDED by the freshness-pipelines lane, same reason
  // as loopdown/anthology above: archiveText.ts now carries a wall-clock
  // generatedAt, and it had no refresh entry at all before this — check was
  // its only automated path, so removing check with nothing added would have
  // made it purely manual, same trap system-graph's own comment names.
  { id: "archive-text", script: "gen-archive-text.mjs", npmName: "gen:archive-text", kind: "network",
    inputs: [], outputs: ["src/data/archiveText.ts"], stages: { refresh: 26 } },

  // Manual/occasional: no npm alias, no stage. README documents each by name.
  { id: "store", script: "gen-store.mjs", npmName: "gen:store", kind: "network",
    inputs: [], outputs: ["src/data/store.ts"], stages: {} },
  { id: "store-archive", script: "gen-store-archive.mjs", npmName: null, kind: "network",
    inputs: [], outputs: [".store-archive-cache.json", ".store-since-cache.json"], stages: {} },
  { id: "store-siblings", script: "gen-store-siblings.mjs", npmName: null, kind: "network",
    inputs: [], outputs: [".store-siblings.json"], stages: {} },
  { id: "store-flavours", script: "gen-store-flavours.mjs", npmName: null, kind: "private-env",
    inputs: [], outputs: [".store-flavours.json"], stages: {} },
  // Refuses to run without MAPS_TAKEOUT_DIR pointing at a private Google
  // Maps Takeout export (same posture as gen-store-flavours.mjs above);
  // MAPS_PHOTOS_DIR is optional (falls back to the committed thumbnails).
  { id: "maps-places", script: "gen-maps-places.mjs", npmName: null, kind: "private-env",
    inputs: [], outputs: ["src/data/generated/mapsPlaces.ts", "public/globe/maps/**"], stages: {} },
  { id: "excelsior", script: "gen-excelsior.mjs", npmName: null, kind: "network",
    inputs: [], outputs: ["src/data/excelsior.ts", "public/excelsior/pages/**"], stages: {} },
  // Manual annual refresh, deliberately NOT wired into any build/refresh/check
  // chain (its own header says so, live-data-spec.md#1.3, #4 R6): the mean
  // barely moves year to year.
  { id: "pune-normals", script: "gen-pune-normals.mjs", npmName: "gen:pune-normals", kind: "network",
    inputs: [], outputs: ["src/data/generated/puneNormals.ts"], stages: {} },
  // Manual/occasional, same posture as gen-pune-normals.mjs above (its own
  // header says so, live-data-spec.md#1.3, #4 R6): a 34 MB CSV fetch, run by
  // hand when the star catalogue needs a refresh.
  { id: "starfield", script: "gen-starfield.mjs", npmName: "gen:starfield", kind: "network",
    inputs: [], outputs: ["public/sky/stars-hyg41-m5.bin"], stages: {} },
  // Manual/occasional, same posture as gen-excelsior.mjs above (its own header
  // says so): needs `tesseract` on PATH, a system binary no CI runner can be
  // assumed to have. No network call of its own — OCRs the pages the sibling
  // script above already rendered and committed.
  { id: "excelsior-text", script: "gen-excelsior-text.mjs", npmName: null, kind: "local",
    inputs: ["heavy/excelsior/pages/**"], outputs: ["heavy/excelsior/text/*.json"], stages: {} },
  // Manual/occasional in the same sense as the four above, but for a
  // different reason: its one real input (.lighthouseci/, gitignored) only
  // exists right after a Lighthouse run, so it structurally cannot run
  // before prebuild/predev, refresh.mjs or check-generated.mjs — it runs
  // from .github/workflows/lighthouse.yml, straight after `npx @lhci/cli
  // autorun`, not from any of the three chains this file feeds.
  { id: "lighthouse-summary", script: "gen-lighthouse-summary.mjs", npmName: "gen:lighthouse-summary", kind: "local",
    inputs: [], outputs: ["src/data/generated/lighthouse.ts"], stages: {} },
  // postbuild hashes the exact prerendered HTML deployed with its middleware.
  // The policy manifest and SSR response helper must come from this same build.
  { id: "csp", script: "gen-csp.mjs", npmName: null, kind: "local",
    inputs: [], outputs: ["dist/csp-policy.json", "dist/csp/response.mjs"], stages: {} },
  // Manual/occasional (its own header says so, G13): `npm run gen:river`.
  // Fetches the Overpass mirrors on demand; keeps the committed snapshot on
  // total mirror failure rather than failing the build.
  { id: "river-osm", script: "gen-river-osm.mjs", npmName: "gen:river", kind: "network",
    inputs: [], outputs: ["src/data/osm/mutha.json"], stages: {} },
  // Manual/occasional, same posture as gen-pune-normals.mjs above (its own
  // header says so, G13): bakes the Black Marble night-radiance land mask by
  // hand; the build must never block on NASA's server.
  { id: "globe-earth", script: "gen-globe-earth.mjs", npmName: "gen:globe-earth", kind: "network",
    inputs: [], outputs: ["public/sky/earth-720x360.bin"], stages: {} },
  // Manual/occasional, same posture as gen-globe-earth.mjs above (its own
  // header says so, G13): bakes country centroids from Natural Earth's
  // admin-0 GeoJSON mirror by hand.
  { id: "globe-geo", script: "gen-globe-geo.mjs", npmName: "gen:globe-geo", kind: "network",
    inputs: [], outputs: ["src/world/globe/centroids.ts"], stages: {} },
  // Deterministic local node (living-ledger-spec §3.4 D5): reads GRAMMAR +
  // the committed Ledger (src/world/v2/ledger.ts), which itself reads the
  // seven sources below through src/data/*.ts — so it must run after all
  // seven refresh. Real input edges (not just stage-number ties) enforce
  // that order via stageOrder's topological sort. P2-wire (M22, M62).
  // Manual/occasional (M68): orchestrates the ~22 World v2 Blender landmark
  // kits (needs a local Blender 5.2 LTS binary, one process at a time, G0
  // cap) — never registered in the build pipeline, same posture as the other
  // manual generators above.
  { id: "world-models", script: "gen-world-models.mjs", npmName: "gen:world-models", kind: "local",
    inputs: [], outputs: ["heavy/world/models/*.glb"], stages: {} },
  // Manual/scheduled only (idea-atlas C4, M31): calls a live provider, so it
  // is never a required build/refresh/check gate — runs only from
  // ai-golden-eval.yml (workflow_dispatch + weekly, P2-wire). Writes
  // "not-run" and exits 0 with no provider key configured.
  { id: "ai-golden-eval", script: "eval-ai-golden.mjs", npmName: null, kind: "private-env",
    inputs: [], outputs: ["src/data/generated/aiEval.ts"], stages: {} },
  { id: "world-grammar", script: "gen-world-grammar.mjs", npmName: "gen:world-grammar", kind: "local",
    inputs: [
      "src/data/projectStats.ts", "src/data/chess.ts", "src/data/store.ts",
      "src/data/writing.ts", "src/data/weeb.ts", "src/data/timeline.ts", "src/data/history.ts",
    ],
    outputs: ["src/world/v2/generated/growthCounts.json", "src/world/v2/generated/placements.json"],
    stages: { refresh: 29 } },
];

// gen-ops scans every top-level data file. Run it after their producers so
// refreshing history or the system graph cannot invalidate the perimeter.
GENERATORS.find((g) => g.id === "ops").inputs = GENERATORS
  .filter((g) => g.id !== "ops")
  .flatMap((g) => g.outputs)
  .filter((out) => /^src\/data\/[^/]+\.ts$/.test(out));

// Fold freshnessSla.ts's SLA_DAYS in as a field on the node that owns each
// named file, rather than a second table a reader has to cross-reference by
// hand. freshnessSla.ts keeps exporting SLA_DAYS/MUST_BE_STAMPED itself —
// this only adds a view, it does not move the policy.
for (const g of GENERATORS) {
  for (const out of g.outputs) {
    const base = out.split("/").pop();
    if (base in SLA_DAYS) g.slaDays = SLA_DAYS[base];
  }
}

/**
 * Kahn's algorithm over inputs/outputs, scoped to one stage. Nodes with no
 * ordering relationship break ties by their declared `stages[stage]`
 * position, so the result reads the same as the order already proven out in
 * production — this is a real topological sort, not a comment asserting one.
 */
export function stageOrder(stage) {
  return orderNodes(
    GENERATORS.filter((g) => stage in g.stages),
    (g) => g.stages[stage],
    `stage "${stage}"`,
  );
}

function orderNodes(nodes, position, label) {
  const byOutput = new Map();
  for (const g of nodes) for (const out of g.outputs) byOutput.set(out, g.id);

  const indegree = new Map(nodes.map((g) => [g.id, 0]));
  const consumers = new Map(nodes.map((g) => [g.id, []]));
  for (const g of nodes) {
    for (const input of g.inputs) {
      const producerId = byOutput.get(input);
      if (producerId && producerId !== g.id) {
        consumers.get(producerId).push(g.id);
        indegree.set(g.id, indegree.get(g.id) + 1);
      }
    }
  }

  const byId = new Map(nodes.map((g) => [g.id, g]));
  const byPosition = (a, b) => position(a) - position(b);
  const ready = nodes.filter((g) => indegree.get(g.id) === 0).sort(byPosition);
  const order = [];
  while (ready.length) {
    const next = ready.shift();
    order.push(next);
    for (const consumerId of consumers.get(next.id)) {
      indegree.set(consumerId, indegree.get(consumerId) - 1);
      if (indegree.get(consumerId) === 0) {
        const pos = ready.findIndex((g) => byPosition(g, byId.get(consumerId)) > 0);
        ready.splice(pos === -1 ? ready.length : pos, 0, byId.get(consumerId));
      }
    }
  }
  if (order.length !== nodes.length) {
    const stuck = nodes.filter((g) => !order.includes(g)).map((g) => g.id);
    throw new Error(`generators.mjs: unresolved dependency (cycle?) in ${label}: ${stuck.join(", ")}`);
  }
  return order;
}

/**
 * Generators `npm run regen` must NOT run, each with the reason. Everything else that is
 * kind local or sibling and sits in any pipeline stage runs, in dependency order, INCLUDING
 * the stamped ones check-generated.mjs leaves out of DETERMINISTIC (gen-ops, gen-system-graph,
 * gen-sitemap, gen-world-plate): regen is "make the committed files current", not "prove them
 * deterministic", so a wall-clock stamp is the point, not a defect.
 */
export const REGEN_SKIP = {
  "project-heroes": "re-encodes PNGs and the encoder is not byte-stable: eight binary diffs from identical pixels",
  images: "AVIF/WebP siblings are gitignored, so nothing committed derives from it; sharp over ~190 rasters costs minutes (prebuild runs it)",
  og: "renders PNG images (public/projects/*/og.png): binary churn, and no data file derives from it",
};

/**
 * Every generator `npm run regen` runs, topologically sorted over real inputs/outputs. Network
 * and private-env nodes are out (a regen must be offline and hermetic on a bare checkout);
 * sibling nodes are in because they degrade to "keep committed figures" when a repo is absent.
 * Tie-break: refresh position, else build position, else check position after both.
 */
export function regenOrder() {
  const nodes = GENERATORS.filter(
    (g) => (g.kind === "local" || g.kind === "sibling") && Object.keys(g.stages).length > 0 && !(g.id in REGEN_SKIP),
  );
  return orderNodes(nodes, (g) => g.stages.refresh ?? 100 + (g.stages.build ?? 100 + (g.stages.check ?? 0)), "regen");
}

/** package.json's prebuild/predev derive from this via scripts/run-pipeline.mjs. */
export const BUILD_CHAIN = stageOrder("build");

// The hermetic-build gate, mechanically enforced rather than left as a
// convention a node's placement here could quietly violate: a deploy and a
// dev boot (prebuild/predev, both scripts/run-pipeline.mjs build) must make
// zero outbound requests and leave zero dirty files, so no node with a
// network fetch, a required private env var, or a sibling-repo read/write
// may run in this stage. This throws at import time — on `npm run build`,
// on `npm test` (generators.test.mjs imports this module), and on
// check:generated — so a generator moved back into the build stage without
// also being reclassified fails immediately, everywhere, not just in CI.
for (const g of BUILD_CHAIN) {
  if (g.kind !== "local") {
    throw new Error(
      `generators.mjs: "${g.id}" is kind="${g.kind}" but is declared in the build ` +
        `stage — only kind="local" nodes may run there (prebuild/predev must make ` +
        `zero outbound requests). Move it to refresh-only or reclassify it.`,
    );
  }
}

/** refresh.mjs's STEPS derives from this (npm script names, `npm run` needs one). */
export const REFRESH_STEPS = stageOrder("refresh").map((g) => g.npmName);
/** check-generated.mjs's DETERMINISTIC derives from this (script filenames). */
export const CHECK_DETERMINISTIC = stageOrder("check").map((g) => g.script);
