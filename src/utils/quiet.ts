/*
 * Motion holds: while a show is on screen (a pack opening), warm-up work waits. Safari has no requestIdleCallback, so its
 * idle slots are plain timers that fired in the middle of the pack's tear and flicks (frames of 70-200 ms).
 * (As on the NFL edition's utils/quiet.ts, without its page-quiet helpers.)
 */
let holds = 0;
let held: (() => void)[] = [];
/** Holds warm-up work until the returned release is called (and a short beat after, for the closing motion). */
export const holdIdle = (): (() => void) => {
  holds++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--holds > 0) return;
    window.setTimeout(() => {
      if (holds) return;
      const fns = held;
      held = [];
      fns.forEach((f) => f());
    }, 900);
  };
};
/** Runs `fn` now, or once every hold is released. */
export const whenFree = (fn: () => void): void => {
  if (holds) held.push(fn);
  else fn();
};
/** Runs `fn` in the next idle slot (4 s at most), after any hold is released. */
export const idleSlot = (fn: () => void): void => {
  const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const go = () => whenFree(fn);
  if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 });
  else window.setTimeout(go, 300);
};
