import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWaitlistAlert } from "@/hooks/use-waitlist-alert";

const start = vi.fn();
const vibrate = vi.fn();
class FakeAudio {
  state = "running";
  currentTime = 0;
  destination = {};
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);
  createOscillator() { return { frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn() }; }
  createGain() { return { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }; }
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("AudioContext", FakeAudio);
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("avisos de mesa disponível", () => {
  it("não toca nem vibra antes do cliente ativar", () => {
    renderHook(() => useWaitlistAlert("chamado-1"));
    expect(start).not.toHaveBeenCalled();
    expect(vibrate).not.toHaveBeenCalled();
  });
  it("apita e vibra no novo chamado, sem repetir nas atualizações da mesma mesa", async () => {
    const { result, rerender } = renderHook(({ id }) => useWaitlistAlert(id), { initialProps: { id: null as string | null } });
    await act(async () => { await result.current.enable(); });
    start.mockClear(); vibrate.mockClear();
    rerender({ id: "chamado-1" });
    expect(start).toHaveBeenCalledTimes(3);
    expect(vibrate).toHaveBeenCalledWith([300, 150, 300, 150, 600]);
    rerender({ id: "chamado-1" });
    expect(start).toHaveBeenCalledTimes(3);
  });
  it("permite ouvir um chamado já disponível ao ativar", async () => {
    const { result } = renderHook(() => useWaitlistAlert("chamado-1"));
    await act(async () => { await result.current.enable(); });
    expect(result.current.enabled).toBe(true);
    expect(start).toHaveBeenCalledTimes(3);
  });
});