import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRoom, loadRoom, saveRoom } from "./roomState";

const store = new Map();
const working = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
afterEach(() => { store.clear(); vi.unstubAllGlobals(); });

describe("roomState", () => {
  it("gives back this interview only, until cleared", () => {
    vi.stubGlobal("sessionStorage", working);
    saveRoom(1, { answer: "half a sen", timeLeft: 0 });
    expect(loadRoom(1)).toEqual({ answer: "half a sen", timeLeft: 0 });
    expect(loadRoom(2)).toBeNull();
    clearRoom();
    expect(loadRoom(1)).toBeNull();
  });
  it("survives blocked or damaged storage", () => {
    const no = () => { throw new Error("blocked"); };
    vi.stubGlobal("sessionStorage", { getItem: no, setItem: no, removeItem: no });
    expect(() => { saveRoom(1, {}); clearRoom(); }).not.toThrow();
    expect(loadRoom(1)).toBeNull();
    vi.stubGlobal("sessionStorage", { ...working, getItem: () => "{oops" });
    expect(loadRoom(1)).toBeNull();
  });
});
