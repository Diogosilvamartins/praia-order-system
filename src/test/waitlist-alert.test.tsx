import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWaitlistAlert } from "@/hooks/use-waitlist-alert";

const start = vi.fn();
const vibrate = vi.fn();
const BEEPS = 4;
class FakeAudio {
  state = "suspended";
  currentTime = 0;
  destination = {};
  resume = vi.fn(async () => { this.state = "running"; });
  close = vi.fn().mockResolvedValue(undefined);
  createBuffer() { return {}; }
  createBufferSource() { return { buffer: null, connect: vi.fn(), start: vi.fn() }; }
  createOscillator() { return { type: "", frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn() }; }
  createGain() { return { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }; }
}
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("AudioContext", FakeAudio);
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const tap = async () => { await act(async () => { document.body.click(); await Promise.resolve(); await Promise.resolve(); }); };

describe("avisos de mesa disponível", () => {
  it("não toca antes de o cliente tocar na tela", () => {
    renderHook(() => useWaitlistAlert("chamado-1"));
    expect(start).not.toHaveBeenCalled();
  });
  it("qualquer toque na página libera o som e o chamado pendente toca na hora", async () => {
    const { result } = renderHook(() => useWaitlistAlert("chamado-1"));
    await tap();
    expect(result.current.enabled).toBe(true);
    expect(start).toHaveBeenCalledTimes(BEEPS);
  });
  it("repete som e vibração até o cliente confirmar, e não toca de novo no mesmo chamado", async () => {
    const { result, rerender } = renderHook(({ id }) => useWaitlistAlert(id), { initialProps: { id: null as string | null } });
    await tap();
    expect(start).not.toHaveBeenCalled();
    rerender({ id: "chamado-1" });
    expect(result.current.ringing).toBe(true);
    expect(start).toHaveBeenCalledTimes(BEEPS);
    expect(vibrate).toHaveBeenCalledWith([400, 150, 400, 150, 800]);
    act(() => { vi.advanceTimersByTime(8000); });
    expect(start).toHaveBeenCalledTimes(BEEPS * 3);
    act(() => { result.current.acknowledge(); });
    expect(result.current.ringing).toBe(false);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(start).toHaveBeenCalledTimes(BEEPS * 3);
    // recarregar a página não reinicia o aviso já confirmado
    const again = renderHook(() => useWaitlistAlert("chamado-1"));
    expect(again.result.current.ringing).toBe(false);
  });
  it("um novo chamado volta a tocar depois de um já confirmado", async () => {
    const { result, rerender } = renderHook(({ id }) => useWaitlistAlert(id), { initialProps: { id: "chamado-1" as string | null } });
    await tap();
    act(() => { result.current.acknowledge(); });
    start.mockClear();
    rerender({ id: "chamado-2" });
    expect(start).toHaveBeenCalledTimes(BEEPS);
  });
  it("retoma o som quando o telefone suspendeu o áudio em segundo plano", async () => {
    const { rerender } = renderHook(({ id }) => useWaitlistAlert(id), { initialProps: { id: null as string | null } });
    await tap();
    rerender({ id: "chamado-1" });
    start.mockClear();
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await Promise.resolve(); });
    expect(start).toHaveBeenCalledTimes(BEEPS);
  });
  it("mantém a tela acesa enquanto o cliente espera", async () => {
    const request = vi.fn().mockResolvedValue({ release: vi.fn().mockResolvedValue(undefined) });
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
    const { result } = renderHook(() => useWaitlistAlert(null, true));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(request).toHaveBeenCalledWith("screen");
    expect(result.current.awake).toBe(true);
    Reflect.deleteProperty(navigator, "wakeLock");
  });
});
