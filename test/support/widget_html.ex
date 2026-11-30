defmodule Hcaptcha.WidgetHTML do
  @moduledoc false

  def config(html) do
    [_, attribute] = Regex.run(~r/data-hcaptcha="([^"]*)"/, html)

    attribute
    |> String.replace(["&quot;", "&#39;", "&lt;", "&gt;", "&amp;"], fn
      "&quot;" -> ~s(")
      "&#39;" -> "'"
      "&lt;" -> "<"
      "&gt;" -> ">"
      "&amp;" -> "&"
    end)
    |> Jason.decode!()
  end

  def script_configs(html) do
    ~r/var\{id,nonce\}=(\{.*?\});/
    |> Regex.scan(html)
    |> Enum.map(fn [_, json] -> Jason.decode!(json) end)
  end

  def script_config(html), do: html |> script_configs() |> hd()
end
