import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "test-token";
const SOURCE = readFileSync(resolve(process.cwd(), "lib/hcaptcha/mock_api.js"), "utf8").replace(
  "__CONFIG__",
  JSON.stringify({ token: TOKEN }),
);

function load(query) {
  const dom = new JSDOM('<!doctype html><body><form><div id="w"></div></form></body>', {
    runScripts: "outside-only",
    virtualConsole: new VirtualConsole(),
  });
  const win = dom.window;
  win.setTimeout = setTimeout;
  Object.defineProperty(win.document, "currentScript", {
    value: { src: `http://localhost/hcaptcha/api.js?${query}` },
  });
  win.loaded = vi.fn();
  win.eval(SOURCE);
  return win;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("mock API script", () => {
  it("calls the onload function named in its URL", () => {
    const win = load("render=explicit&delay=500&onload=loaded");
    expect(win.loaded).toHaveBeenCalledTimes(1);
    expect(typeof win.hcaptcha.render).toBe("function");
  });

  it("opens the challenge at once, then answers with the token after the delay", async () => {
    const win = load("delay=500");
    const opened = vi.fn();
    const id = win.hcaptcha.render(win.document.getElementById("w"), {
      size: "invisible",
      "open-callback": opened,
    });

    const answer = vi.fn();
    win.hcaptcha.execute(id, { async: true }).then(answer);
    expect(opened).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(499);
    expect(answer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toHaveBeenCalledWith({ response: TOKEN });
  });

  it("waits 2 seconds when the URL gives no delay", async () => {
    const win = load("");
    const answer = vi.fn();
    win.hcaptcha.execute(win.hcaptcha.render("w", { size: "invisible" })).then(answer);

    await vi.advanceTimersByTimeAsync(1999);
    expect(answer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toHaveBeenCalled();
  });

  it("gives the checkbox widget the token in a field and to the callback after the delay", async () => {
    const win = load("delay=500");
    const callback = vi.fn();
    win.hcaptcha.render("w", { callback });

    await vi.advanceTimersByTimeAsync(500);
    expect(callback).toHaveBeenCalledWith(TOKEN);
    expect(win.document.querySelector('[name="h-captcha-response"]').value).toBe(TOKEN);
  });

  it("keeps the token in a field of the container, which reset empties", async () => {
    const win = load("delay=500");
    const id = win.hcaptcha.render("w", { size: "invisible" });
    const field = win.document.querySelector('#w [name="h-captcha-response"]');
    expect(field.value).toBe("");

    win.hcaptcha.execute(id, { async: true });
    await vi.advanceTimersByTimeAsync(500);
    expect(field.value).toBe(TOKEN);
    expect(win.hcaptcha.getResponse(id)).toBe(TOKEN);

    win.hcaptcha.reset(id);
    expect(field.value).toBe("");
  });

  it("takes the field and the label out of the container on remove, and closes a running challenge", async () => {
    const win = load("delay=500");
    const id = win.hcaptcha.render("w", { size: "invisible" });
    const closed = vi.fn();
    win.hcaptcha.execute(id, { async: true }).catch(closed);

    win.hcaptcha.remove(id);
    await vi.advanceTimersByTimeAsync(500);

    expect(win.document.getElementById("w").children).toHaveLength(0);
    expect(closed).toHaveBeenCalledWith("challenge-closed");
  });
});
