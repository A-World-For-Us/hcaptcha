// Fake https://js.hcaptcha.com/1/api.js, served by Hcaptcha.MockApi with the test token.
((config) => {
  const params = new URL(document.currentScript.src).searchParams;
  const delay = Number(params.get("delay") ?? 2000);
  const wait = () => new Promise((resolve) => window.setTimeout(resolve, delay));
  const widgets = [];

  window.hcaptcha = {
    render(container, options) {
      const element =
        typeof container === "string" ? document.getElementById(container) : container;
      element.textContent = "hCaptcha mock";
      if (options.size !== "invisible") {
        wait().then(() => {
          const field = document.createElement("textarea");
          field.name = "h-captcha-response";
          field.hidden = true;
          field.value = config.token;
          element.append(field);
          options.callback?.(config.token);
        });
      }
      return String(widgets.push(options) - 1);
    },
    async execute(id) {
      widgets[id]?.["open-callback"]?.();
      await wait();
      return { response: config.token };
    },
    reset() {},
    remove() {},
  };

  const onload = params.get("onload");
  if (onload) window[onload]?.();
})(__CONFIG__);
