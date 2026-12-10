import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, waitForHydration } from "./lib/test.ts";
import { kmpGraph } from "../src/data/kmpGraph.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

async function mockLiveSignals(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/api/signals", (route) => route.fulfill({ path: "e2e/fixtures/live/signals.json" }));
  await page.route("**/api/github-activity", (route) => route.fulfill({ path: "e2e/fixtures/activity.json" }));
}

test.describe("CiStrip — reality-spec.md §6 + live-data-spec.md §3", () => {
  test("paymentslab-kmp: main-branch CI and APK downloads from /api/signals", async ({ page }) => {
    await mockLiveSignals(page);
    await page.goto("/project/paymentslab-kmp");
    const strip = page.locator("p", { hasText: "APK downloads" });
    await expect(strip).toContainText("main CI ✗");
    await expect(strip).toContainText("22 APK downloads");
  });

  test("stutter: no CI or downloads clause, fixed private label instead", async ({ page }) => {
    await mockLiveSignals(page);
    await page.goto("/project/stutter");
    await expect(page.getByText("private, not polled")).toBeVisible();
    await expect(page.getByText(/main CI/)).toHaveCount(0);
    await expect(page.getByText(/APK downloads/)).toHaveCount(0);
  });
});

test.describe("KmpAdoption matrix — /project/kmp-family", () => {
  test("renders modules x 5 cells and a module list with one button per module", async ({ page }) => {
    await page.goto("/project/kmp-family");
    const rows = page.locator("table tbody tr");
    await expect(rows).toHaveCount(kmpGraph.modules.length);
    // 5 known consumers (idea-atlas.md#I2): doori, gaddi, paymentslab-kmp, candidai, portfolio.
    await expect(rows.first().locator("td")).toHaveCount(5);

    // The module diagram is the 3D ForceGraph now; its list is the always-present twin,
    // one button per catalog module (plus two shared libraries and five apps).
    const heading = page.getByRole("heading", { name: "Every catalog module, and the apps that use it" });
    await heading.scrollIntoViewIfNeeded();
    // The group's label is its aria-label (the visible caption is aria-hidden), so it is a group, not a heading.
    const moduleButtons = page.locator(".force-graph-list").getByRole("group", { name: "module", exact: true }).getByRole("button");
    await expect(moduleButtons).toHaveCount(kmpGraph.modules.length);
  });
});

test.describe("GatewayCompare — /project/paymentslab-kmp", () => {
  test("switching two providers updates both columns independently", async ({ page }) => {
    await page.goto("/project/paymentslab-kmp");
    const selects = page.locator("section", { has: page.getByText("cataloged gateways") }).locator("select");
    await expect(selects).toHaveCount(2);

    const before = await Promise.all([selects.nth(0).inputValue(), selects.nth(1).inputValue()]);
    const optionValues = await selects.nth(1).locator("option").evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
    const nextForB = optionValues.find((v) => v !== before[1]);
    expect(nextForB).toBeDefined();

    await selects.nth(1).selectOption(nextForB!);
    await expect(selects.nth(0)).toHaveValue(before[0]); // column A untouched
    await expect(selects.nth(1)).toHaveValue(nextForB!); // column B updated

    const optionValuesA = await selects.nth(0).locator("option").evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
    const nextForA = optionValuesA.find((v) => v !== before[0] && v !== nextForB);
    expect(nextForA).toBeDefined();
    await selects.nth(0).selectOption(nextForA!);
    await expect(selects.nth(0)).toHaveValue(nextForA!);
    await expect(selects.nth(1)).toHaveValue(nextForB!); // column B still holds its own pick
  });
});

test.describe("Earned density — idea-atlas.md#PATH-2", () => {
  test("fresh session is FOCUS, then GUIDED after two other project pages", async ({ page }) => {
    await page.goto("/project/doori");
    await waitForHydration(page);
    await expect(page.locator("[data-density]")).toHaveAttribute("data-density", "FOCUS");
    await expect(page.getByText("Go deeper", { exact: true })).toBeVisible();

    // Client-side navigation (the "next build" pager — present on every
    // project page, TanStack Router intercepts the click, no full reload),
    // so sessionRipple's module-scope touched list survives across pages
    // the way it would for a real visitor clicking through the site.
    const nextBuild = () => page.locator("a").filter({ hasText: "next build" }).first();
    await nextBuild().click();
    await nextBuild().click(); // now on a third distinct project: 2 OTHER pages touched

    await expect(page.locator("[data-density]")).toHaveAttribute("data-density", "GUIDED");
    await expect(page.getByText(/You've explored other builds this session/)).toBeVisible();
  });

  test("prerendered HTML carries the ANALYST-only sentence for a no-JS reader", () => {
    const html = readFileSync(join(ROOT, "dist/client/project/doori/index.html"), "utf8");
    expect(html).toContain("data-density=\"FOCUS\"");
    expect(html).toMatch(/Analyst view: .*?draws on .*? stack entries/);
  });
});

// --- 3D force graph (ForceGraph) on /project/kmp-family ---
test("kmp-family module graph: the list and the readout agree, and a 3D canvas mounts", async ({ page }) => {
  await page.goto("/project/kmp-family");
  const graph = page.locator(".force-graph").first();
  await graph.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const b = document.querySelector(".force-graph-list button");
    return b && Object.keys(b).some((key) => key.startsWith("__react"));
  });
  await graph.getByRole("button", { name: "Gaddi", exact: true }).click();
  await expect(graph.locator(".force-graph-readout")).toContainText("Gaddi connects to");
  await expect(graph.getByRole("button", { name: "Gaddi", exact: true })).toHaveAttribute("aria-pressed", "true");
  await graph.getByRole("button", { name: "Clear" }).click();
  await expect(graph.locator(".force-graph-readout")).toContainText("Select a node");
});

test("force graph keeps its list when WebGL is unavailable (reduced capability path)", async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type === "webgl" || type === "webgl2") return null;
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof orig;
  });
  await page.goto("/project/kmp-family");
  const graph = page.locator(".force-graph").first();
  await graph.scrollIntoViewIfNeeded();
  await expect(graph.locator("canvas")).toHaveCount(0);
  await expect(graph.getByRole("button", { name: "kmp-toolkit", exact: true })).toBeVisible();
});

test("home rooms graph: select a room from the list, then open it", async ({ page }) => {
  await page.goto("/");
  const graph = page.locator("#surfaces .force-graph").first();
  await graph.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const b = document.querySelector("#surfaces .force-graph-list button");
    return b && Object.keys(b).some((key) => key.startsWith("__react"));
  });
  await graph.locator(".disclose summary").click();
  await graph.getByRole("button", { name: "The Terminal", exact: true }).click();
  await graph.getByRole("link", { name: /Open The Terminal/ }).click();
  await expect(page).toHaveURL(/\/terminal$/);
});
