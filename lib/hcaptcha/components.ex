if Code.ensure_loaded?(Phoenix.Component) do
  defmodule Hcaptcha.Components do
    @moduledoc """
    The hCaptcha widget as a HEEx component, for forms posted to a controller and for LiveView
    `phx-submit` forms. See the README.
    """

    use Phoenix.Component

    @doc """
    Renders the widget inside a form.

    With `size="invisible"`, submitting the form runs the challenge, then sends the form with
    `h-captcha-response`. In a LiveView, the `Hcaptcha` hook must be registered, and the token
    arrives in the params of the `phx-submit` event.

    In a LiveView `phx-submit` form, use `size="invisible"`: a ticked checkbox keeps its used
    token after the server answers.

    Raises `ArgumentError` when neither the `sitekey` attribute nor `:public_key` is set.
    """
    attr :id, :string, required: true, doc: "the id of the container, stable across renders"
    attr :sitekey, :string, default: nil, doc: "the sitekey, `Hcaptcha.public_key/0` when unset"
    attr :size, :string, default: nil, doc: ~s("invisible" runs the challenge on submit)
    attr :theme, :string, default: nil, doc: "hCaptcha widget setting"
    attr :type, :string, default: nil, doc: "hCaptcha widget setting"
    attr :tabindex, :any, default: nil, doc: "hCaptcha widget setting"
    attr :badge, :string, default: nil, doc: "hCaptcha widget setting"
    attr :hl, :string, default: nil, doc: "widget language. The first widget on a page sets it."

    attr :onload, :string,
      default: nil,
      doc: "global JavaScript function called when the API is ready. The first widget sets it."

    attr :callback, :string,
      default: nil,
      doc: "global JavaScript function called with the token"

    attr :class, :string, default: nil, doc: "CSS class of the container"
    attr :nonce, :string, default: nil, doc: "CSP nonce for the inline script and the API script"
    attr :rest, :global, doc: "other HTML attributes of the container"

    @spec hcaptcha(map()) :: Phoenix.LiveView.Rendered.t()
    def hcaptcha(assigns) do
      sitekey = assigns.sitekey || Hcaptcha.public_key()

      if is_nil(sitekey) do
        raise ArgumentError,
              "hcaptcha: no sitekey. Pass the sitekey attribute or set :public_key in the config"
      end

      options =
        assigns
        |> Map.take(Hcaptcha.Template.options())
        |> Map.to_list()
        |> Keyword.put(:public_key, sitekey)

      assigns =
        assign(assigns,
          config: Hcaptcha.Template.config(options),
          script: {:safe, Hcaptcha.Template.script(assigns.id, assigns.nonce)}
        )

      ~H"""
      <div
        id={@id}
        class={@class}
        phx-hook="Hcaptcha"
        phx-update="ignore"
        data-hcaptcha={@config}
        {@rest}
      >
      </div>
      <script nonce={@nonce}><%= @script %></script>
      """
    end
  end
end
