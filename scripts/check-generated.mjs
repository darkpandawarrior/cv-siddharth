// Fails when a committed generated artifact disagrees with the generator that
// writes it.
//
// WHY THIS EXISTS. On 2026-08-31 the chess-panes work landed a generated
// CvChessData.kt in cv-siddharth-kmp while the gen-kotlin-data.mjs change that
// produces it stayed uncommitted here. Both repos' CI was green. Anyone running
// prebuild on a fresh checkout would have regenerated that file without the
// fields the Compose screen reads:
//
//   node scripts/gen-kotlin-data.mjs   -> 12 files, 1 changed
//   ./gradlew :cmp-shared:compileKotlinJvm -> 159 errors
//
// Nothing could see it, because no gate in either repo runs the other repo's
// build, and a stale artifact compiles perfectly until the day it does not.
//
// WHAT IS AND IS NOT LISTED HERE. Only generators that are BYTE-DETERMINISTIC:
// same committed inputs, same bytes out, every run. Those must never drift, so
// a diff is a defect and this fails.
//
// Generators reading a live source (the chess APIs, the Play Store sweep, git
// commit counts) legitimately produce different bytes every run and are NOT
// listed. Their staleness is a different question with a different answer
// already in the repo: a dated stamp and a per-file deadline in
// freshnessSla.ts, tuned to how fast each source actually moves.
//
// Four are deliberately absent despite deriving from committed inputs:
//   gen-project-heroes.mjs re-encodes PNGs and the encoder is not byte-stable,
//     so all eight heroes differ on a second run from identical pixels.
//   gen-store-flavours.mjs refuses to run without SHELF_RIDER_REPO and
//     SHELF_DRIVER_REPO pointing at two private checkouts, so it cannot run on
//     a CI box at all. It looked deterministic only because an early version of
//     this check swallowed its exit code.
//   gen-excelsior.mjs was listed here in #59 and failed on CI every run after,
//     which is how it was found: its PDF cache is .gitignore'd, so on a runner
//     the cache is always empty and it curls three PDFs off flip.manit.ac.in
//     before it can count a page. That is a LIVE SOURCE, and the rule at the
//     top of this comment already excludes those — it was classified by running
//     it on a laptop where the cache and poppler both happened to exist. The
//     committed pages under heavy/excelsior/pages are tracked and stable; it
//     is the fetch, not the artifact, that cannot be reproduced.
//   gen-ops.mjs stamps `opsGeneratedAt` with the wall-clock date at the moment
//     it runs (gen-ops.mjs: `new Date().toISOString().slice(0, 10)`), not a
//     value derived from any committed input. It was listed here until this
//     lane found it as the first of the arch-L4 acceptance run's five
//     disagreeing files: on a repo checked out and re-run one calendar day
//     after ops.ts was last committed, ops.ts and CvOpsData.kt (which imports
//     opsGeneratedAt verbatim, gen-kotlin-data.mjs:57,801) ALWAYS disagree,
//     which is exactly the false positive that let refresh-twin.yml's
//     `if: always()` commit-over-red pattern look load-bearing for six days
//     straight rather than a bug worth fixing. Its staleness is the same
//     dated-stamp question every other live source here answers.
//
// Adding a generator forces the choice: deterministic goes here, live gets an
// SLA entry. Neither is a default, which is the point.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { dirtyState } from "./lib/generated-state.mjs";
import { CHECK_DETERMINISTIC as DETERMINISTIC } from "./generators.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Same variable gen-kotlin-data.mjs writes to, so the twin this compares is the twin it regenerated.
const KMP = process.env.CV_SIDDHARTH_KMP_ROOT ?? join(root, "..", "cv-siddharth-kmp");

// ORDER IS LOAD-BEARING: gen-kotlin-data reads the corpora the others write,
// so running it first emits Kotlin from a stale source and the check then
// fails on an artifact it just produced itself. This used to be a second
// hand-kept list whose own comment claimed it "mirrors prebuild's order" —
// nothing enforced that, and it was never checked. The order now comes from
// scripts/generators.mjs's topological sort over the real inputs/outputs
// declared there, so parity with the other two consumers (package.json's
// build chain, refresh.mjs's STEPS) is structural, not a claim in a comment.

/** The exact command that repairs a failure, with the env this run used so it points at the same twin. */
function regenCommand() {
  const env = ["CV_REPOS_ROOT", "CV_SIDDHARTH_KMP_ROOT"]
    .filter((k) => process.env[k])
    .map((k) => `${k}=${JSON.stringify(process.env[k])}`);
  return [...env, "npm run regen"].join(" ");
}

/** Repos this checks. The second is the whole reason the guard exists. */
const REPOS = [
  { label: "cv-siddharth", dir: root },
  { label: "cv-siddharth-kmp", dir: KMP },
];

// arch-L12: this used to `continue` past a missing repo, which is how the
// cross-repo half of this check silently passed on EVERY PR — ci.yml never
// checked cv-siddharth-kmp out, so `before.has("cv-siddharth-kmp")` was
// always false and the diff loop below had nothing to compare, forever. A
// gate whose real check never ran is a gate that reports green by
// construction, not because gen-kotlin-data.mjs's output was ever verified.
// The fix on the other side is ci.yml now checking the sibling out (see
// that workflow) — this side stops tolerating its absence.
const before = new Map();
for (const r of REPOS) {
  if (!existsSync(r.dir)) {
    console.error(
      `check-generated: ${r.label} is not checked out at ${r.dir}.\n\n` +
        (r.label === "cv-siddharth-kmp"
          ? "gen-kotlin-data.mjs's cross-repo byte-diff — the whole reason this script exists, see\n" +
            "the header comment above — cannot run without it, and that gap is exactly how a stale\n" +
            "CvChessData.kt reached main past two green CIs. Check the sibling out first (ci.yml and\n" +
            "refresh-twin.yml both do) rather than silently skipping this half of the check.\n"
          : ""),
    );
    process.exit(1);
  }
  before.set(r.label, dirtyState(r.dir));
}

for (const g of DETERMINISTIC) {
  execFileSync("node", [join(root, "scripts", g)], { stdio: "ignore" });
}

const moved = [];
for (const r of REPOS) {
  if (!before.has(r.label)) continue;
  const after = dirtyState(r.dir);
  const prior = before.get(r.label);
  for (const path of new Set([...prior.keys(), ...after.keys()])) {
    if (prior.get(path) !== after.get(path)) moved.push(`${r.label}: ${path}`);
  }
}

// CHECK_GENERATED_TWIN_DRIFT=handoff (refresh-media.yml only): a content refresh
// moves the corpora gen-kotlin-data reads, so the twin drifts by construction;
// refresh-twin lands it right after (workflow_run). Twin-only drift is then a
// hand-off, not a failure. Site-side drift is never tolerated.
const twinOnly = moved.length > 0 && moved.every((m) => m.startsWith("cv-siddharth-kmp:"));
if (twinOnly && process.env.CHECK_GENERATED_TWIN_DRIFT === "handoff") {
  console.warn(
    "check-generated: twin-only drift, handed off to refresh-twin:\n\n" +
      moved.map((m) => "  " + m).join("\n") + "\n",
  );
  process.exit(0);
}
if (moved.length) {
  console.error(
    "check-generated: a committed artifact disagrees with its generator.\n\n" +
      moved.map((m) => "  " + m).join("\n") +
      "\n\nFix: run this, then commit the site diff here and the twin diff in\n" +
      "cv-siddharth-kmp (use the SAME branch name in both, see CONTRIBUTING.md):\n\n" +
      `  ${regenCommand()}\n\n` +
      "It runs every offline generator in dependency order, including the stamped\n" +
      "ones this check skips (gen-ops). If one of the files above is not actually\n" +
      "deterministic, take it out of DETERMINISTIC (scripts/generators.mjs) and say\n" +
      "why, rather than committing churn on every run.\n",
  );
  process.exit(1);
}

console.log(`check-generated: ${DETERMINISTIC.length} deterministic generators, no drift.`);
