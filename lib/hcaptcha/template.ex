defmodule Hcaptcha.Template do
  @moduledoc """
  Renders the widget of `Hcaptcha.Components.hcaptcha/1` as a string, for templates other than
  HEEx.

  The API script loads once per page, so several widgets can share a page. Do not load `api.js`
  yourself on such a page.
  """

  @script_path Path.join(__DIR__, "template.js")
  @external_resource @script_path
  [script_head, script_tail] = String.split(File.read!(@script_path), "__CONFIG__")
  @script_head script_head
  @script_tail script_tail

  @api_url "https://js.hcaptcha.com/1/api.js"
  @widget_options [:theme, :type, :tabindex, :size, :badge]

  @doc """
  Returns the widget HTML as a string, for templates other than HEEx. In HEEx, use
  `Hcaptcha.Components.hcaptcha/1`.

  ## Options

    * `:public_key` - the sitekey (default `Hcaptcha.public_key/0`)
    * `:theme`, `:type`, `:tabindex`, `:size`, `:badge` - hCaptcha widget settings
    * `:hl` - widget language. The first call on a page sets it.
    * `:onload` - global JavaScript function called when the API is ready. The first call on a
      page sets it.
    * `:callback` - global JavaScript function called with the token
    * `:class` - CSS class of the container
    * `:nonce` - CSP nonce for the inline script and the API script

  With `size: "invisible"`, submitting the form runs the challenge, then sends the form with the
  token. If the script does not load within 10 seconds, or the challenge neither answers nor opens
  within 20 seconds, the form is sent without a token. Once the form is sent, the widget ignores
  further submits until the page loads again. Use one widget per form.

  Raises when `:class`, `:nonce` or a value sent to the script is not valid UTF-8.
  """
  @spec display(keyword()) :: String.t()
  def display(options \\ []) do
    id = "h-captcha-" <> Base.encode16(:crypto.strong_rand_bytes(6), case: :lower)

    IO.iodata_to_binary([
      "<div",
      attributes(
        id: id,
        class: options[:class],
        "phx-hook": "Hcaptcha",
        "phx-update": "ignore",
        "data-hcaptcha": config(options)
      ),
      "></div>\n<script",
      attributes(nonce: options[:nonce]),
      ">\n",
      script(id, options[:nonce]),
      "</script>"
    ])
  end

  @doc false
  @spec options() :: [atom()]
  def options, do: @widget_options ++ [:hl, :onload, :callback]

  @doc false
  @spec config(keyword()) :: String.t()
  def config(options) do
    Jason.encode!(%{
      invisible: options[:size] == "invisible",
      src: api_url(options),
      callback: options[:callback],
      onload: options[:onload],
      widget: widget(options)
    })
  end

  @doc false
  @spec script(String.t(), String.t() | nil) :: iodata()
  def script(id, nonce) do
    [@script_head, Jason.encode!(%{id: id, nonce: nonce}, escape: :html_safe), @script_tail]
  end

  defp widget(options) do
    options
    |> Keyword.take(@widget_options)
    |> Map.new()
    |> Map.put(:sitekey, options[:public_key] || Hcaptcha.public_key())
    |> Map.reject(fn {_key, value} -> is_nil(value) end)
    |> Map.new(fn {key, value} -> {key, to_string(value)} end)
  end

  @doc false
  @spec api_url(keyword()) :: String.t()
  def api_url(options) do
    query =
      [render: "explicit"] ++ if(options[:hl], do: [hl: options[:hl]], else: [])

    :hcaptcha
    |> Application.get_env(:api_url, @api_url)
    |> URI.parse()
    |> URI.append_query(URI.encode_query(query))
    |> URI.to_string()
  end

  defp attributes(attributes) do
    for {name, value} <- attributes, value not in [nil, ""], into: "" do
      ~s( #{name}="#{escape_html(utf8!(value))}")
    end
  end

  defp escape_html(string) do
    for <<char <- string>>, into: "" do
      case char do
        ?& -> "&amp;"
        ?< -> "&lt;"
        ?> -> "&gt;"
        ?" -> "&quot;"
        ?' -> "&#39;"
        _ -> <<char>>
      end
    end
  end

  defp utf8!(value) do
    string = to_string(value)

    if String.valid?(string) do
      string
    else
      raise ArgumentError, "hcaptcha template option is not valid UTF-8: #{inspect(string)}"
    end
  end
end
