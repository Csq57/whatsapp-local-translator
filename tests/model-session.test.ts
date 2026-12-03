import { afterEach, describe, expect, it, vi } from "vitest";
import { openModel } from "../src/model-session";

afterEach(() => vi.useRealTimers());

describe("installed model recovery", () => {
  it("opens an installed model when the download request remains pending and releases the late session", async () => {
    vi.useFakeTimers();
    const late = { destroy: vi.fn() };
    const ready = { destroy: vi.fn() };
    let finish!: (s: typeof late) => void;
    const create = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(ready);
    const available = vi.fn().mockResolvedValueOnce("downloading").mockResolvedValue("available");
    const result = openModel(create, available);
    await vi.advanceTimersByTimeAsync(3000);
    expect(create).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(result).resolves.toBe(ready);
    finish(late);
    await Promise.resolve();
    expect(late.destroy).toHaveBeenCalledOnce();
    expect(ready.destroy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
