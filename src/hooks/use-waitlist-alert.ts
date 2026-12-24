import { useCallback, useEffect, useRef, useState } from "react";

const ACK_KEY = "beachserve_waitlist_ack";
const RING_EVERY_MS = 4000;
const MAX_RINGS = 45; // about three minutes
const PATTERN = [400, 150, 400, 150, 800];

type AudioCtor = typeof AudioContext;
type WakeLock = { release: () => Promise<void> };
type Nav = Navigator & {
  audioSession?: { type: string };
  wakeLock?: { request: (type: "screen") => Promise<WakeLock> };
};

function readAck() {
  try { return localStorage.getItem(ACK_KEY); } catch { return null; }
}
function vibrate() {
  try { return navigator.vibrate?.(PATTERN) ?? false; } catch { return false; }
}

/**
 * Table-ready alert for the customer's waiting page.
 * - Sound is unlocked by the first tap anywhere on the page (phones block audio before a tap).
 * - The alert repeats until the customer acknowledges it, so a missed beep is not a missed table.
 * - While `watching`, the screen is kept awake: a locked phone stops the page and the alert.
 */
export function useWaitlistAlert(noticeId: string | null, watching = false) {
  const audio = useRef<AudioContext | null>(null);
  const unlocking = useRef<Promise<void> | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState(false);
  const [acked, setAcked] = useState<string | null>(readAck);
  const [awake, setAwake] = useState(false);
  const ringing = !!noticeId && acked !== noticeId;
  const canVibrate = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    const play = () => {
      [880, 1175, 880, 1175].forEach((frequency, i) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + i * 0.3;
        oscillator.type = "square";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.6, start + 0.02);
        gain.gain.linearRampToValueAtTime(0, start + 0.24);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.26);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
      });
    };
    if (ctx.state === "running") play();
    // Phones suspend audio when the page goes to the background; wake it up again.
    else void ctx.resume().then(() => { if (ctx.state === "running") play(); }).catch(() => {});
  }, []);

  const unlock = useCallback(() => {
    if (unlocking.current) return unlocking.current;
    const run = (async () => {
      const Ctor: AudioCtor | undefined = window.AudioContext || (window as typeof window & { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!Ctor) throw new Error("Audio unavailable");
      // iPhone: play even with the side switch on silent.
      try { const session = (navigator as Nav).audioSession; if (session) session.type = "playback"; } catch { /* not supported */ }
      if (!audio.current || audio.current.state === "closed") audio.current = new Ctor();
      const ctx = audio.current;
      try {
        // A silent sound inside the tap is what unlocks audio on iPhone.
        const source = ctx.createBufferSource();
        source.buffer = ctx.createBuffer(1, 1, 22050);
        source.connect(ctx.destination);
        source.start(0);
      } catch { /* resume below is enough elsewhere */ }
      await ctx.resume();
      if (ctx.state !== "running") throw new Error("Audio blocked");
      setEnabled(true);
      setError(false);
    })();
    unlocking.current = run;
    void run.catch(() => {}).finally(() => { unlocking.current = null; });
    return run;
  }, []);

  // Explicit button: unlock and let the customer hear and feel the alert.
  const enable = useCallback(async () => {
    try {
      await unlock();
      beep();
      vibrate();
    } catch {
      setError(true);
      setEnabled(false);
    }
  }, [beep, unlock]);

  const acknowledge = useCallback(() => {
    if (!noticeId) return;
    try { localStorage.setItem(ACK_KEY, noticeId); } catch { /* private mode */ }
    setAcked(noticeId);
    try { navigator.vibrate?.(0); } catch { /* unsupported */ }
  }, [noticeId]);

  // Any tap on the page (including sending the form) unlocks the sound.
  useEffect(() => {
    if (enabled) return;
    const onTap = () => { void unlock().catch(() => {}); };
    const events = ["click", "touchend", "keydown"] as const;
    events.forEach(e => document.addEventListener(e, onTap, true));
    return () => events.forEach(e => document.removeEventListener(e, onTap, true));
  }, [enabled, unlock]);

  // Ring until acknowledged; restarts at once when sound gets unlocked or the page comes back.
  useEffect(() => {
    if (!ringing) return;
    let count = 0;
    const fire = () => { beep(); vibrate(); };
    fire();
    const timer = setInterval(() => { if (++count >= MAX_RINGS) clearInterval(timer); else fire(); }, RING_EVERY_MS);
    const onVisible = () => { if (document.visibilityState === "visible") fire(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [ringing, enabled, beep]);

  // Keep the screen on while waiting, and take the lock back when the page returns.
  useEffect(() => {
    const wakeLock = (navigator as Nav).wakeLock;
    if (!watching || !wakeLock) return;
    let lock: WakeLock | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await wakeLock.request("screen");
        if (cancelled) { void next.release().catch(() => {}); return; }
        lock = next;
        setAwake(true);
      } catch { setAwake(false); }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
      setAwake(false);
    };
  }, [watching]);

  useEffect(() => () => {
    void audio.current?.close().catch(() => {});
    audio.current = null;
  }, []);

  return { enabled, enable, error, ringing, acknowledge, canVibrate, awake };
}
