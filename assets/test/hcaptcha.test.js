import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SRC = "https://js.hcaptcha.com/1/api.js?render=explicit";
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const settle = async () => {
  for (let i = 0; i < 5; i++) await tick();
};

let Hcaptcha;
let api;
let pushed;

function fakeApi() {
  const calls = [];
  return {
    calls,
    render: vi.fn((el, options) => {
      api.options = options;
      return "widget-1";
    }),
    execute: vi.fn((id, options) => {
      if (!options?.async) throw new Error("execute needs { async: true }");
      return new Promise((resolve, reject) => calls.push({ resolve, reject }));
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };
}

const scripts = () => [...document.head.querySelectorAll("script")];

function bootApi() {
  window.hcaptcha = api;
  window[new URL(scripts()[0].src).searchParams.get("onload")]();
}

function mount({ id = "captcha", config = {}, form = '<form phx-submit="save">' } = {}) {
  document.body.insertAdjacentHTML(
    "beforeend",
    `${form}<input name="email" value="a@example.com"><div id="${id}"></div>
     <button id="${id}-go">Go</button></form>`,
  );
  const el = document.getElementById(id);
  el.dataset.hcaptcha = JSON.stringify({
    invisible: true,
    src: SRC,
    callback: null,
    onload: null,
    widget: { sitekey: "site", size: "invisible" },
    ...config,
  });
  const hook = Object.create(Hcaptcha);
  hook.el = el;
  hook.mounted();
  return { hook, el, form: el.closest("form"), button: document.getElementById(`${id}-go`) };
}

// Acts as LiveView, which listens to submit on window in the bubbling phase.
function onLiveSubmit(event) {
  if (!event.target.hasAttribute("phx-submit")) return;
  event.preventDefault();
  pushed.push(Object.fromEntries(new FormData(event.target, event.submitter)));
}

beforeEach(async () => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  delete window.hcaptcha;
  delete window.hcaptchaElixir;
  api = fakeApi();
  pushed = [];
  window.addEventListener("submit", onLiveSubmit);
  vi.resetModules();
  ({ Hcaptcha } = await import("../js/hcaptcha.js"));
});

afterEach(() => {
  window.removeEventListener("submit", onLiveSubmit);
  vi.restoreAllMocks();
});

describe("script loading", () => {
  it("adds one script for two hooks, with the nonce of the page scripts", () => {
    const pageScript = document.createElement("script");
    pageScript.nonce = "n0nce";
    document.body.append(pageScript);
    mount({ id: "a" });
    mount({ id: "b" });

    expect(scripts()).toHaveLength(1);
    expect(scripts()[0].nonce).toBe("n0nce");
    expect(scripts()[0].src).toBe(`${SRC}&onload=hcaptchaElixirOnload`);
  });

  it("renders every hook with its settings only after the onload callback", async () => {
    mount({ id: "a" });
    mount({ id: "b" });
    await settle();
    expect(api.render).not.toHaveBeenCalled();

    bootApi();
    await settle();

    expect(api.render).toHaveBeenCalledTimes(2);
    expect(api.options).toMatchObject({ sitekey: "site", size: "invisible" });
  });

  it("loads the script again for a hook mounted after a failure", async () => {
    mount({ id: "a" });
    scripts()[0].onerror();
    await settle();
    expect(scripts()).toHaveLength(0);

    mount({ id: "b" });

    expect(scripts()).toHaveLength(1);
  });
});

describe("phx-submit form", () => {
  it("holds the submit during the challenge, then hands LiveView one event with the token and the button", async () => {
    const { button } = mount();
    bootApi();
    await settle();

    button.click();
    button.click();
    await settle();
    expect(pushed).toEqual([]);
    expect(api.execute).toHaveBeenCalledTimes(1);

    api.calls[0].resolve({ response: "token-1" });
    await settle();

    expect(pushed).toEqual([{ email: "a@example.com", "h-captcha-response": "token-1" }]);
  });

  it("writes the token inside the container, which LiveView leaves alone on patches", async () => {
    const { el, button } = mount();
    bootApi();
    await settle();

    button.click();
    await settle();
    api.calls[0].resolve({ response: "token-1" });
    await settle();

    expect(el.querySelector('[name="h-captcha-response"]').value).toBe("token-1");
  });

  it("runs a new challenge on the next submit, since LiveView keeps the page", async () => {
    const { button } = mount();
    bootApi();
    await settle();

    button.click();
    await settle();
    api.calls[0].resolve({ response: "token-1" });
    await settle();
    button.click();
    await settle();
    api.calls[1].resolve({ response: "token-2" });
    await settle();

    expect(pushed.map((params) => params["h-captcha-response"])).toEqual(["token-1", "token-2"]);
  });

  it("hands the event without a token when the script failed to load", async () => {
    const { button } = mount();
    scripts()[0].onerror();
    await settle();

    button.click();
    await settle();

    expect(pushed).toEqual([{ email: "a@example.com" }]);
  });

  it("sends nothing when the challenge is closed, and runs a new one on the next submit", async () => {
    const { button } = mount();
    bootApi();
    await settle();

    button.click();
    await settle();
    api.calls[0].reject("challenge-closed");
    await settle();
    expect(pushed).toEqual([]);

    button.click();
    await settle();
    expect(api.execute).toHaveBeenCalledTimes(2);
  });
});

it("sends nothing natively when requestSubmit fails in a phx-submit form", async () => {
  const { button } = mount();
  const native = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
  vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {
    throw new Error("unsupported");
  });
  bootApi();
  await settle();

  button.click();
  await settle();
  api.calls[0].resolve({ response: "token-1" });
  await settle();

  expect(native).not.toHaveBeenCalled();
});

describe("form posted to a controller", () => {
  it("keeps the lock after the send, since the page changes", async () => {
    const { form, button } = mount({ form: '<form method="post" action="/verify">' });
    const sent = [];
    form.addEventListener("submit", () => sent.push(new FormData(form).get("h-captcha-response")));
    // jsdom has no navigation: the submit event goes out, and nothing cancels it.
    vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(function (submitter) {
      this.dispatchEvent(new SubmitEvent("submit", { submitter, bubbles: true, cancelable: true }));
    });
    bootApi();
    await settle();

    button.click();
    await settle();
    api.calls[0].resolve({ response: "token-1" });
    await settle();
    button.click();
    await settle();

    expect(sent).toEqual(["token-1"]);
    expect(api.execute).toHaveBeenCalledTimes(1);
  });
});

describe("destroyed", () => {
  it("removes the widget and stops listening to the form", async () => {
    const { hook, button } = mount();
    bootApi();
    await settle();

    hook.destroyed();
    button.click();
    await settle();

    expect(api.remove).toHaveBeenCalledWith("widget-1");
    expect(api.execute).not.toHaveBeenCalled();
    expect(pushed).toEqual([{ email: "a@example.com" }]);
  });

  it("does not render when destroyed before the API loads", async () => {
    const { hook } = mount();
    hook.destroyed();

    bootApi();
    await settle();

    expect(api.render).not.toHaveBeenCalled();
  });

  it("drops a challenge that answers after the hook is gone", async () => {
    const { hook, button } = mount();
    bootApi();
    await settle();

    button.click();
    await settle();
    hook.destroyed();
    api.calls[0].resolve({ response: "token-1" });
    await settle();

    expect(pushed).toEqual([]);
  });
});

it("logs an error and listens to nothing without a form", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  document.body.innerHTML = '<div id="lonely"></div>';
  const el = document.getElementById("lonely");
  el.dataset.hcaptcha = JSON.stringify({ invisible: true, src: SRC, widget: { sitekey: "s" } });
  const hook = Object.create(Hcaptcha);
  hook.el = el;
  hook.mounted();

  expect(error).toHaveBeenCalledWith("hCaptcha: #lonely must be inside a <form>");
  error.mockRestore();
});
