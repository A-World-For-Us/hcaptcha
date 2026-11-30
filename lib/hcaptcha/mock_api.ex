if Code.ensure_loaded?(Plug) do
  defmodule Hcaptcha.MockApi do
    @moduledoc """
    Plug that serves a fake hCaptcha API script, for development. See the README.

    The script answers every challenge with `Hcaptcha.TestKeys.token/0` after the `delay` given in
    its URL, in milliseconds (2000 by default).

    ## Options

      * `:path` - the request path it answers (default `"/hcaptcha/api.js"`)
    """

    @behaviour Plug

    @script_path Path.join(__DIR__, "mock_api.js")
    @external_resource @script_path
    @script String.replace(
              File.read!(@script_path),
              "__CONFIG__",
              Jason.encode!(%{token: Hcaptcha.TestKeys.token()})
            )

    @impl Plug
    def init(options), do: Keyword.get(options, :path, "/hcaptcha/api.js")

    @impl Plug
    def call(%Plug.Conn{method: "GET", request_path: path} = conn, path) do
      conn
      |> Plug.Conn.put_resp_content_type("text/javascript")
      |> Plug.Conn.send_resp(200, @script)
      |> Plug.Conn.halt()
    end

    def call(conn, _path), do: conn
  end
end
