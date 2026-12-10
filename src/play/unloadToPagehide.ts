/**
 * Chrome 159 turned `unload` off by default (Permissions-Policy `unload` is no
 * longer allowed), and logs "Permissions policy violation: unload is not
 * allowed in this document." for every registration. The caller here is not
 * our code: y-protocols' Awareness, bundled inside playhtml 2.17.0 (the latest
 * release), registers one in its constructor to drop this tab's presence on
 * exit. That console error failed every route's "no console errors" e2e check
 * and the spine suite on CI, on main as well as on PRs, once the runner picked
 * up Chrome 159.
 *
 * `pagehide` is the supported replacement and fires in every case `unload`
 * did, so the one registration is re-pointed there. Only window-level
 * `unload` is touched; nothing else is wrapped. Idempotent.
 */
let installed = false;

export function redirectUnloadToPagehide(target: Window = window): void {
  if (installed) return;
  installed = true;
  const original = target.addEventListener.bind(target) as Window["addEventListener"];
  target.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => original(type === "unload" ? "pagehide" : type, listener, options)) as Window["addEventListener"];
}
