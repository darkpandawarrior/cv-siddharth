import { test, expect, waitForHydration } from "./lib/test.ts";
import { SECTION_ID_LIST } from "../src/lib/navigation.ts";

// The rail (src/AnomalyRail.tsx) and its instrument-view overlay
// (src/InstrumentView.tsx) are the most focus-sensitive component on the
// site — a dialog with a manual `inert` sweep and a manual focus trap — and
// had zero e2e coverage before this spec. Finding I2 in the 2026-08-05 final
// review (a route change while the overlay is open un-inerts the background)
// lived entirely in that gap: e2e/navigation.spec.ts's existing
// `[role=dialog]` count-is-0 check passes trivially because nothing there
// ever opens the dialog.

const RAIL_NAV = "Timeline"; // aria-label shared by both the rail's <nav> and the instrument view's dialog

test.describe("anomaly rail — links", () => {
  test("all nine facet links are present, have discernible names, and are keyboard-reachable", async ({ page }) => {
    await page.goto("/");
    const links = page.getByRole("navigation", { name: RAIL_NAV }).getByRole("link");
    await expect(links).toHaveCount(9);

    for (const link of await links.all()) {
      await expect(link).toHaveAccessibleName(/.+/);
    }

    // Real anchors in normal DOM order — a Tab from the first one lands on
    // the second, no bespoke keyboard handling required.
    await links.first().focus();
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(links.nth(1)).toBeFocused();
  });

  test("a rail link navigates to its route (no full page reload)", async ({ page }) => {
    await page.goto("/");
    const seenUrls: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) seenUrls.push(frame.url());
    });

    await page.getByRole("navigation", { name: RAIL_NAV }).getByRole("link", { name: /^Labs/ }).click();
    await expect(page).toHaveURL(/\/lab$/);
    await expect(page.locator("body")).toContainText(/lab/i);

    // I5: these used to be raw <a href> — every cross-route click left the
    // SPA for a full document load. A router-native <Link> never bounces
    // through a `/#…` intermediate URL the way the legacy hash shim did.
    expect(seenUrls.some((u) => u.includes("/#"))).toBe(false);
  });
});

test.describe("instrument view — open, close, focus, inert", () => {
  test("`\\` opens the instrument view; Escape closes it; focus returns to the rail", async ({ page }) => {
    // networkidle, not just domcontentloaded — the `\` handler is attached by
    // a useEffect that only runs post-hydration, and this test's very first
    // action is a bare keypress with nothing to wait on beforehand.
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page.locator("dialog, [role=dialog]")).toHaveCount(0);

    await page.keyboard.press("\\");
    const dialog = page.getByRole("dialog", { name: RAIL_NAV });
    await expect(dialog).toBeVisible();
    await expect(page.locator(".anomaly-rail, .instrument-view")).toHaveCount(2);

    // Focus lands inside the dialog on open.
    const active = await page.evaluate(() => document.activeElement?.closest(".instrument-view") != null);
    expect(active).toBe(true);

    // Every body-level sibling of the dialog is inert while it's open.
    const inertCount = await page.evaluate(() => document.querySelectorAll("[inert]").length);
    expect(inertCount).toBeGreaterThan(0);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".anomaly-rail")).toBeFocused();

    // Closed: zero dialogs in the a11y tree, zero leaked inert.
    await expect(page.locator("dialog, [role=dialog]")).toHaveCount(0);
    // Polled, not sampled once. "Leaks nothing" is a claim about the settled
    // state: while the overlay unmounts and the destination route mounts,
    // elements can legitimately carry [inert] for a frame or two. Reading a
    // single frame right after the URL flips scored that in-flight moment as
    // a leak, which is why this went red roughly one full run in three.
    await expect
      .poll(() => page.evaluate(() => document.querySelectorAll("[inert]").length))
      .toBe(0);
  });

  // I2: the terminal's ` hotkey (registered globally in __root.tsx) used to
  // navigate away without the overlay's own effects ever running their
  // cleanup, because InstrumentView's inert sweep snapshots
  // document.body.children once at open time — a route change swaps that
  // routed node out from under the snapshot. Measured before the fix: inert
  // siblings dropped 5 → 4 and the dialog stayed open over a reachable page.
  test("navigating away while the overlay is open closes it and leaks nothing (I2 regression)", async ({ page }) => {
    await page.goto("/excelsior", { waitUntil: "networkidle" });
    await page.keyboard.press("\\");
    await expect(page.getByRole("dialog", { name: RAIL_NAV })).toBeVisible();

    await page.keyboard.press("`"); // __root.tsx's global terminal hotkey
    await expect(page).toHaveURL(/\/terminal$/);

    await expect(page.locator("dialog, [role=dialog]")).toHaveCount(0);
    // Polled, not sampled once. "Leaks nothing" is a claim about the settled
    // state: while the overlay unmounts and the destination route mounts,
    // elements can legitimately carry [inert] for a frame or two. Reading a
    // single frame right after the URL flips scored that in-flight moment as
    // a leak, which is why this went red roughly one full run in three.
    await expect
      .poll(() => page.evaluate(() => document.querySelectorAll("[inert]").length))
      .toBe(0);
  });
});

// C1: under prefers-reduced-motion, useCanvasLoop fast-forwards, draws once,
// and returns with no rAF loop — but the ResizeObserver it registers always
// delivers one initial callback after that, which used to reset the canvas
// bitmap (canvas.width assignment) and wipe the one and only frame. Measured
// before the fix: 0 non-transparent pixels vs 644 under no-preference.
test("rail canvas is non-blank under prefers-reduced-motion (C1 regression)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const canvas = page.locator(".anomaly-rail-canvas");
  await expect(canvas).toBeAttached();

  const countPixels = () =>
    canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext("2d")!;
      const { data } = ctx.getImageData(0, 0, el.width, el.height);
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) count++;
      return count;
    });

  // Polled, not a fixed sleep: the rail is now behind `<Hydrate when={idle()}>`
  // (src/routes/__root.tsx), a real dynamic-import boundary — its own chunk
  // fetch plus the idle callback can genuinely take longer than the fixed
  // 300ms this used to wait, on a loaded machine, without the draw itself
  // being broken. `toBeAttached()` above only proves the canvas EXISTS
  // (present even in the server-rendered markup this boundary preserves
  // until it hydrates) — it says nothing about whether useCanvasLoop's
  // effect, which requires the boundary to have actually hydrated, has run.
  await expect.poll(countPixels, { timeout: 5_000 }).toBeGreaterThan(0);
});

// The Evidence Atlas, home-scenes-and-chrome: AnomalyRail draws section
// wayfinding on "/" — one tick per SECTION_ID_LIST entry, additive alongside
// the Timeline facet nav above (unchanged, per the two tests at the top of
// this file). "Unchanged elsewhere" means no second nav shows up off-home.
test.describe("anomaly rail — section wayfinding (home only)", () => {
  test("on / the rail shows one tick per SECTION_ID_LIST entry and the active marker moves after scrolling to #skills", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await waitForHydration(page);

    const sections = page.getByRole("navigation", { name: "Sections" });
    // <button>, not <Link> — TanStack's <Link> marks any link to the current
    // pathname "active" regardless of hash, which stamped all thirteen with
    // its own aria-current and ate the Timeline nav's pointer events beneath
    // it (see AnomalyRail.tsx's comment on the switch).
    const ticks = sections.getByRole("button");
    await expect(ticks).toHaveCount(SECTION_ID_LIST.length);

    for (const tick of await ticks.all()) {
      await expect(tick).toHaveAccessibleName(/.+/);
    }

    // "top" is the section a fresh load starts on.
    await expect
      .poll(() => sections.locator('button[aria-current="true"]').count())
      .toBe(1);

    // Skills is now near the end of a shorter page: the document cannot always scroll far enough
    // to put its top in the observer band (15% to 30% from the top), so the section after it
    // (EB Profiles) can hold the marker at the bottom. Either is the marker moving correctly.
    // The sections above Skills hydrate lazily and change height after the first jump (the
    // document grows by several hundred px), so a single scrollIntoView can land short and leave
    // the marker on the section before it ("Resources"). Re-issue the scroll on every poll: the
    // assertion is that the marker follows the viewport, not that the first jump was exact.
    await expect
      .poll(async () => {
        await page.evaluate(() => document.getElementById("skills")?.scrollIntoView({ block: "start" }));
        return sections.locator('button[aria-current="true"]').getAttribute("aria-label");
      })
      .toMatch(/^(Skills|EB Profiles)$/);
  });

  test("the section nav does not render off the home route", async ({ page }) => {
    await page.goto("/lab", { waitUntil: "networkidle" });
    await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    // The facet nav is exactly what it always was there — nine links, same
    // as the top-of-file test asserts on "/".
    await expect(page.getByRole("navigation", { name: "Timeline" }).getByRole("link")).toHaveCount(9);
  });
});
