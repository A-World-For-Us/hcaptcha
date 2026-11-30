const FIELD_NAME = "h-captcha-response";
const CHALLENGE_TIMEOUT_MS = 20000;
const LOAD_TIMEOUT_MS = 10000;

const DISMISSED = ["challenge-closed", "challenge-expired"];

const apiReady = () => typeof window.hcaptcha?.render === "function";

const errorCode = (error) => (typeof error === "string" ? error : error?.message);

function callGlobal(name, ...args) {
  if (typeof window[name] !== "function") return;
  try {
    window[name](...args);
  } catch (error) {
    window.reportError?.(error);
  }
}

function loadApi({ src, onload, nonce }) {
  return new Promise((resolve, reject) => {
    if (apiReady()) return resolve(window.hcaptcha);

    const script = document.createElement("script");

    const settle = (error) => {
      if (!error && apiReady()) return resolve(window.hcaptcha);
      script.remove();
      reject(error ?? new Error("hCaptcha API has no render function"));
    };

    window[onload] = () => settle();

    script.src = `${src}&onload=${onload}`;
    script.async = true;
    if (nonce) script.nonce = nonce;
    script.onerror = () => settle(new Error("hCaptcha script failed to load"));
    document.head.append(script);
  });
}

async function settleWithin(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = window.setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

function withWatchdog(options) {
  const watch = { timer: undefined };
  return {
    options: { ...options, "open-callback": () => window.clearTimeout(watch.timer) },
    watch,
  };
}

async function solve({ hcaptcha, id, watch }) {
  const timeout = new Promise((_, reject) => {
    watch.timer = window.setTimeout(() => reject("challenge-timeout"), CHALLENGE_TIMEOUT_MS);
  });
  let token = "";
  let dismissed = false;
  try {
    ({ response: token } = await Promise.race([hcaptcha.execute(id, { async: true }), timeout]));
  } catch (error) {
    dismissed = DISMISSED.includes(errorCode(error));
  } finally {
    window.clearTimeout(watch.timer);
  }
  try {
    hcaptcha.reset(id);
  } catch {}
  return { token, dismissed };
}

const responseField = (container) => container.querySelector(`[name="${FIELD_NAME}"]`);

function writeToken(container, token) {
  let field = responseField(container);
  if (!field) {
    field = Object.assign(document.createElement("input"), { type: "hidden", name: FIELD_NAME });
    container.append(field);
  }
  field.value = token;
}

function clearToken(container) {
  const field = responseField(container);
  if (field) field.value = "";
}

const ONLOAD = "hcaptchaElixirOnload";

function loadShared({ src, nonce, onload }) {
  window.hcaptchaElixir ??= loadApi({ src, onload: ONLOAD, nonce }).then(
    () => {
      callGlobal(onload);
      return true;
    },
    () => {
      window.hcaptchaElixir = undefined;
      return false;
    },
  );
  return window.hcaptchaElixir;
}

const isLiveSubmit = (form) => form.hasAttribute("phx-submit");

export function attach(container, config, nonce) {
  const apiLoaded = loadShared({ src: config.src, nonce, onload: config.onload });
  const form = container.closest("form");
  const { options, watch } = config.invisible
    ? withWatchdog(config.widget)
    : { options: { ...config.widget } };
  let widgetId;
  let detached = false;

  apiLoaded.then((ready) => {
    if (!ready || detached) return;
    try {
      widgetId = window.hcaptcha.render(container, options);
    } catch (error) {
      window.reportError?.(error);
    }
  });

  const detach = () => {
    detached = true;
    window.clearTimeout(watch?.timer);
    form?.removeEventListener("submit", onSubmit, true);
    window.removeEventListener("pageshow", onPageShow);
    if (widgetId === undefined) return;
    // LiveView destroys the hooks right before it posts a phx-trigger-action form. The token
    // field lives in the widget, so the widget stays until that post has read it.
    window.setTimeout(() => {
      try {
        window.hcaptcha.remove(widgetId);
      } catch {}
    });
  };

  if (!config.invisible) {
    options.callback = (token) => callGlobal(config.callback, token);
    return detach;
  }

  let busy = false;
  let sending = false;
  let resent;

  // The lock stays only when the send leaves the page. A resend that a handler cancels (LiveView
  // with phx-submit, a fetch submit) or that the browser refuses keeps the page, so the lock ends.
  const sendForm = (submitter) => {
    const formPrototype = window.HTMLFormElement.prototype;
    let leaving = false;
    sending = true;
    resent = undefined;
    try {
      formPrototype.requestSubmit.call(form, submitter);
      leaving = resent !== undefined && !resent.defaultPrevented;
    } catch {
      // A native submit of a phx-submit form would leave LiveView and put the fields in the URL.
      if (!isLiveSubmit(form)) {
        formPrototype.submit.call(form);
        leaving = true;
      }
    } finally {
      sending = false;
    }
    if (!leaving) busy = false;
  };

  const sendWithoutToken = (submitter) => {
    clearToken(container);
    sendForm(submitter);
  };

  async function onSubmit(event) {
    if (sending) {
      resent = event;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (busy) return;
    busy = true;
    const submitter = event.submitter ?? undefined;

    const ready = await settleWithin(apiLoaded, LOAD_TIMEOUT_MS, false);
    // The browser ignores requestSubmit while this submit event runs. Wait one task so the
    // send happens after it.
    await new Promise((resolve) => window.setTimeout(resolve));
    if (detached) return;
    if (!ready || widgetId === undefined) return sendWithoutToken(submitter);

    const { token, dismissed } = await solve({ hcaptcha: window.hcaptcha, id: widgetId, watch });
    if (detached) return;
    if (dismissed) {
      busy = false;
      return;
    }
    if (!token) return sendWithoutToken(submitter);

    callGlobal(config.callback, token);
    writeToken(container, token);
    sendForm(submitter);
  }

  function onPageShow(event) {
    if (event.persisted) busy = false;
  }

  if (!form) {
    console.error(`hCaptcha: #${container.id} must be inside a <form>`);
    return detach;
  }

  form.addEventListener("submit", onSubmit, true);
  window.addEventListener("pageshow", onPageShow);
  return detach;
}
