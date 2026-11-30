import { attach } from "./core.js";

// __CONFIG__ is not defined here. lib/hcaptcha/template.ex replaces it with the JSON config.
const { id, nonce } = __CONFIG__;
const container = document.getElementById(id);

// Inside a LiveView, the Hcaptcha hook attaches the widget once the page is connected. Outside,
// LiveView still mounts hooks on any page where its socket connects, so this script removes the
// hook before that.
if (container && !container.closest("[data-phx-session]")) {
  container.removeAttribute("phx-hook");
  attach(container, JSON.parse(container.dataset.hcaptcha), nonce);
}
