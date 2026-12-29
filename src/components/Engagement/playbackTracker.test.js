import {
  createPlaybackTracker,
  formatTimestamp,
  resumeOffer,
  PROGRESS_INTERVAL_MS,
} from "./playbackTracker";

// KAN-165 acceptance: a fake media element driven tick by tick, with a fake wall clock.
//   * seeking straight to 30 s does not count as a view;
//   * 10 s of real play counts once;
//   * progress is throttled to ~15 s while playing, flushed on pause / ended / hidden / pagehide.

class FakeMedia extends EventTarget {
  constructor() {
    super();
    this.currentTime = 0;
    this.paused = true;
    this.seeking = false;
    this.playbackRate = 1;
  }
  fire(type) {
    this.dispatchEvent(new Event(type));
  }
}

const TICK = 0.25; // seconds between timeupdates, like a real browser

function setup(overrides = {}) {
  const media = new FakeMedia();
  const doc = new EventTarget();
  doc.visibilityState = "visible";
  const win = new EventTarget();
  let clock = 1_000_000;
  const onView = jest.fn();
  const onProgress = jest.fn();
  const tracker = createPlaybackTracker(media, {
    onView,
    onProgress,
    now: () => clock,
    doc,
    win,
    ...overrides,
  });

  const api = {
    media,
    doc,
    win,
    tracker,
    onView,
    onProgress,
    advanceClock: (ms) => {
      clock += ms;
    },
    play() {
      media.paused = false;
      media.fire("play");
      media.fire("playing");
    },
    /** Real playback for `seconds`: media time and wall clock advance together. */
    playFor(seconds) {
      const ticks = Math.round(seconds / TICK);
      for (let i = 0; i < ticks; i += 1) {
        media.currentTime += TICK;
        clock += TICK * 1000;
        media.fire("timeupdate");
      }
    },
    pause() {
      media.paused = true;
      media.fire("pause");
    },
    seek(to) {
      media.seeking = true;
      media.fire("seeking");
      media.currentTime = to;
      media.fire("timeupdate"); // browsers fire timeupdate on a seek
      media.seeking = false;
      media.fire("seeked");
      media.fire("timeupdate");
    },
  };
  return api;
}

describe("view counting", () => {
  test("seeking straight to 30 s does not count as a view", () => {
    const p = setup();
    p.play();
    p.seek(30);
    p.playFor(1);
    expect(p.onView).not.toHaveBeenCalled();
    expect(p.tracker.playedSeconds()).toBeLessThan(1.01);
  });

  test("a seek without a seeking flag (a plain jump in currentTime) is not counted either", () => {
    const p = setup();
    p.play();
    p.playFor(1);
    p.media.currentTime = 40;
    p.media.fire("timeupdate");
    p.playFor(1);
    expect(p.onView).not.toHaveBeenCalled();
    expect(p.tracker.playedSeconds()).toBeCloseTo(2, 5);
  });

  test("10 s of real play counts once", () => {
    const p = setup();
    p.play();
    p.playFor(9.5);
    expect(p.onView).not.toHaveBeenCalled();
    p.playFor(1);
    expect(p.onView).toHaveBeenCalledTimes(1);
    p.playFor(60);
    expect(p.onView).toHaveBeenCalledTimes(1);
  });

  test("played time accumulates across pause, seek and buffering, but gaps never count", () => {
    const p = setup();
    p.play();
    p.playFor(4);
    p.pause();
    p.advanceClock(60_000); // a long pause adds nothing
    p.play();
    p.seek(100);
    p.playFor(4);
    p.media.fire("waiting"); // buffering: time stalls, chain is broken
    p.advanceClock(5_000);
    p.media.fire("playing");
    expect(p.onView).not.toHaveBeenCalled();
    p.playFor(3);
    expect(p.onView).toHaveBeenCalledTimes(1);
  });

  test("time while paused does not count", () => {
    const p = setup();
    p.play();
    p.pause();
    p.media.currentTime = 20; // e.g. scrubbing on the paused timeline
    p.media.fire("timeupdate");
    expect(p.tracker.playedSeconds()).toBe(0);
    expect(p.onView).not.toHaveBeenCalled();
  });
});

describe("progress saving", () => {
  test("throttled to one save per ~15 s while playing", () => {
    const p = setup();
    p.play();
    p.playFor(14);
    expect(p.onProgress).not.toHaveBeenCalled();
    p.playFor(1.5);
    expect(p.onProgress).toHaveBeenCalledTimes(1);
    expect(p.onProgress.mock.calls[0][1]).toEqual({ keepalive: false, reason: "interval" });
    p.playFor(14);
    expect(p.onProgress).toHaveBeenCalledTimes(1);
    p.playFor(1.5);
    expect(p.onProgress).toHaveBeenCalledTimes(2);
    // 60 s of play -> 4 saves in total, never one per timeupdate
    p.playFor(60 - 30);
    expect(p.onProgress).toHaveBeenCalledTimes(4);
    const intervalGaps = p.onProgress.mock.calls.map(([pos]) => pos);
    for (let i = 1; i < intervalGaps.length; i += 1) {
      expect(intervalGaps[i] - intervalGaps[i - 1]).toBeGreaterThanOrEqual(PROGRESS_INTERVAL_MS / 1000);
    }
  });

  test("saves on pause and ended, without a duplicate for the same second", () => {
    const p = setup();
    p.play();
    p.playFor(5);
    p.pause();
    expect(p.onProgress).toHaveBeenCalledTimes(1);
    expect(p.onProgress.mock.calls[0][0]).toBeCloseTo(5, 5);
    expect(p.onProgress.mock.calls[0][1].reason).toBe("pause");
    p.media.fire("ended"); // same position: skipped
    expect(p.onProgress).toHaveBeenCalledTimes(1);

    p.play();
    p.playFor(3);
    p.media.paused = true;
    p.media.fire("ended");
    expect(p.onProgress).toHaveBeenCalledTimes(2);
    expect(p.onProgress.mock.calls[1][1].reason).toBe("ended");
  });

  test("tab hidden and pagehide save with keepalive", () => {
    const p = setup();
    p.play();
    p.playFor(3);
    p.doc.visibilityState = "hidden";
    p.doc.dispatchEvent(new Event("visibilitychange"));
    expect(p.onProgress).toHaveBeenLastCalledWith(3, { keepalive: true, reason: "hidden" });

    p.doc.visibilityState = "visible";
    p.doc.dispatchEvent(new Event("visibilitychange"));
    expect(p.onProgress).toHaveBeenCalledTimes(1);

    p.playFor(2);
    p.win.dispatchEvent(new Event("pagehide"));
    expect(p.onProgress).toHaveBeenLastCalledWith(5, { keepalive: true, reason: "pagehide" });
  });

  test("nothing is saved before playback really started (never overwrite another device's position with 0)", () => {
    const p = setup();
    p.media.currentTime = 0;
    p.win.dispatchEvent(new Event("pagehide"));
    p.doc.visibilityState = "hidden";
    p.doc.dispatchEvent(new Event("visibilitychange"));
    p.media.fire("pause");
    p.tracker.flush("unmount", { keepalive: true });
    expect(p.onProgress).not.toHaveBeenCalled();
  });

  test("a pause resets the 15 s window", () => {
    const p = setup();
    p.play();
    p.playFor(10);
    p.pause(); // save #1 at 10 s
    p.play();
    p.playFor(10); // 10 s after the pause save: no interval save yet
    expect(p.onProgress).toHaveBeenCalledTimes(1);
    p.playFor(5.5);
    expect(p.onProgress).toHaveBeenCalledTimes(2);
  });

  test("destroy removes every listener", () => {
    const p = setup();
    p.tracker.destroy();
    p.play();
    p.playFor(30);
    p.pause();
    p.win.dispatchEvent(new Event("pagehide"));
    expect(p.onView).not.toHaveBeenCalled();
    expect(p.onProgress).not.toHaveBeenCalled();
  });
});

describe("resumeOffer", () => {
  test.each([
    [120, 1000, 120],
    [50, 1000, null], // at 5 %: not in progress yet
    [51, 1000, 51],
    [950, 1000, null], // at 95 %: finished
    [0, 1000, null],
    [120, null, null], // unknown duration: the server never lists it as in progress either
    [null, 1000, null],
    [undefined, undefined, null],
  ])("progress %p of %p -> %p", (progress, duration, expected) => {
    expect(resumeOffer(progress, duration)).toBe(expected);
  });
});

describe("formatTimestamp", () => {
  test.each([
    [0, "0:00"],
    [83, "1:23"],
    [83.9, "1:23"],
    [600, "10:00"],
    [3723, "1:02:03"],
  ])("%p -> %p", (s, expected) => {
    expect(formatTimestamp(s)).toBe(expected);
  });
});
