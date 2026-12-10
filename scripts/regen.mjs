/**
 * `npm run regen`: run every offline generator, in dependency order, and leave the committed
 * generated files current. check-generated.mjs prints this command when it fails.
 *
 * WHY IT EXISTS. #335 changed data without re-running the derived generators and needed #336 to
 * mend it. The failure was never "nobody knew a generator existed", it was "nobody knew WHICH, or
 * in what order". The order already lives in scripts/generators.mjs (regenOrder); this only runs it.
 *
 * WHAT IT RUNS. Every local and sibling node that sits in a build, refresh or check stage,
 * including the stamped ones check-generated.mjs excludes from DETERMINISTIC (gen-ops and its
 * wall-clock stamp, gen-sitemap, gen-system-graph, gen-world-plate). Not network or private-env
 * nodes (use `npm run refresh` for those) and not REGEN_SKIP (binary re-encoders). Run it, commit
 * the diff.
 *
 * TWIN. gen-kotlin-data writes into cv-siddharth-kmp. It looks at CV_SIDDHARTH_KMP_ROOT, else
 * ../cv-siddharth-kmp. Sibling Android/KMP repos for gen-ops, gen-repo-stats and gen-providers
 * come from CV_REPOS_ROOT, else ../.. . All of that is inherited from the environment unchanged,
 * which is exactly what check-generated.mjs and CI use.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { regenOrder, REGEN_SKIP, root } from "./generators.mjs";

const order = regenOrder();
const kmp = process.env.CV_SIDDHARTH_KMP_ROOT ?? join(root, "..", "cv-siddharth-kmp");
const failed = [];

if (process.argv.includes("--list")) {
  console.log(order.map((g) => g.id).join("\n"));
  process.exit(0);
}

for (const node of order) {
  process.stdout.write(`\n---- ${node.id} ----\n`);
  const res = spawnSync("node", [join(root, "scripts", node.script)], { stdio: "inherit" });
  if (res.signal) {
    console.error(`[regen] ${node.id} killed by ${res.signal}, stopping.`);
    process.exit(1);
  }
  if (res.status !== 0) failed.push(node.id);
}

console.log(`\n---- regen summary ----`);
console.log(`  ${order.length - failed.length}/${order.length} generators OK`);
console.log(`  not run, by design: ${Object.keys(REGEN_SKIP).join(", ")} (see REGEN_SKIP), and every network node (npm run refresh)`);
if (!existsSync(kmp)) {
  console.warn(
    `  WARNING: the twin is not checked out at ${kmp}, so gen-kotlin-data wrote nothing there.\n` +
      "  Check out darkpandawarrior/cv-siddharth-kmp beside this repo (same branch name if one exists)\n" +
      "  or set CV_SIDDHARTH_KMP_ROOT, then run this again. Commit the twin's diff in a twin PR.",
  );
}
if (failed.length) {
  console.error(`  FAILED: ${failed.join(", ")}`);
  process.exit(1);
}
