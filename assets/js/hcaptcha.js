import { attach } from "./core.js";

export const Hcaptcha = {
  mounted() {
    const nonce = document.querySelector("script[nonce]")?.nonce;
    this.detach = attach(this.el, JSON.parse(this.el.dataset.hcaptcha), nonce);
  },

  destroyed() {
    this.detach?.();
  },
};
