import { useCallback, useEffect, useRef, useState } from "react";

// Audio is unlocked by an explicit tap, never by a polling response.
export function useWaitlistAlert(noticeId: string | null) {
  const audio = useRef<AudioContext | null>(null);
  const lastNotice = useRef<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState(false);
  const beep = useCallback(() => {
    const ctx = audio.current;
    if (!ctx || ctx.state !== "running") return;
    for (let i = 0; i < 3; i++) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.35;
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.02);
      gain.gain.linearRampToValueAtTime(0, start + 0.22);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.25);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
  }, []);
  const enable = useCallback(async () => {
    try {
      const Audio = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) throw new Error("Audio unavailable");
      if (!audio.current) audio.current = new Audio();
      // Call vibration within the tap for browsers that require user activation.
      navigator.vibrate?.([200, 100, 200]);
      await audio.current.resume();
      if (audio.current.state !== "running") throw new Error("Audio blocked");
      beep();
      if (noticeId) lastNotice.current = noticeId;
      setError(false);
      setEnabled(true);
    } catch {
      setError(true);
      setEnabled(false);
    }
  }, [beep, noticeId]);
  useEffect(() => {
    if (!enabled || !noticeId || noticeId === lastNotice.current) return;
    lastNotice.current = noticeId;
    beep();
    navigator.vibrate?.([300, 150, 300, 150, 600]);
  }, [beep, enabled, noticeId]);
  useEffect(() => () => {
    void audio.current?.close().catch(() => {});
    audio.current = null;
  }, []);
  return { enabled, enable, error };
}