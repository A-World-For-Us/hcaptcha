// Fake https://js.hcaptcha.com/1/api.js, served by Hcaptcha.MockApi with the test token. Like the
// real widget, it keeps the token in a textarea inside the container, which remove() takes away.
((config) => {
  const params = new URL(document.currentScript.src).searchParams;
  const delay = Number(params.get("delay") ?? 2000);
  const wait = () => new Promise((resolve) => window.setTimeout(resolve, delay));
  const widgets = new Map();
  let lastId = 0;

  const answer = (widget) => {
    widget.field.value = config.token;
    return config.token;
  };

  window.hcaptcha = {
    render(container, options) {
      const element =
        typeof container === "string" ? document.getElementById(container) : container;
      const label = document.createElement("span");
      label.textContent = "hCaptcha mock";
      const field = document.createElement("textarea");
      field.name = "h-captcha-response";
      field.hidden = true;
      element.append(label, field);

      const id = String(++lastId);
      const widget = { element, options, field, nodes: [label, field] };
      widgets.set(id, widget);
      if (options.size !== "invisible") {
        wait().then(() => widgets.has(id) && options.callback?.(answer(widget)));
      }
      return id;
    },
    async execute(id) {
      const widget = widgets.get(id);
      widget?.options["open-callback"]?.();
      await wait();
      if (!widgets.has(id)) throw "challenge-closed";
      return { response: answer(widget) };
    },
    getResponse(id) {
      return widgets.get(id)?.field.value ?? "";
    },
    reset(id) {
      const widget = widgets.get(id);
      if (widget) widget.field.value = "";
    },
    remove(id) {
      widgets.get(id)?.nodes.forEach((node) => node.remove());
      widgets.delete(id);
    },
  };

  const onload = params.get("onload");
  if (onload) window[onload]?.();
})(__CONFIG__);
