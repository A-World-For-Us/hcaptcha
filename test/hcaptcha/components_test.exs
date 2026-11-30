defmodule Hcaptcha.ComponentsTest do
  use ExUnit.Case, async: false

  import Phoenix.Component
  import Phoenix.LiveViewTest
  import Hcaptcha.Components
  import Hcaptcha.WidgetHTML

  defp render_widget(assigns) do
    rendered_to_string(~H"<.hcaptcha {@attrs} />")
  end

  defp widget(attrs), do: render_widget(%{attrs: Map.new(attrs)})

  test "renders the container the hook expects, then the script for pages without LiveView" do
    html = widget(id: "captcha", size: "invisible")

    assert html =~ ~r/<div id="captcha" class="" phx-hook="Hcaptcha" phx-update="ignore"/
    assert html =~ ~r/<\/div>\n<script>\/\/ Generated from assets\/js\/template.js/
    assert html =~ ~s(var{id,nonce}={"id":"captcha","nonce":null};)

    assert config(html) == %{
             "invisible" => true,
             "src" => "https://js.hcaptcha.com/1/api.js?render=explicit",
             "callback" => nil,
             "onload" => nil,
             "widget" => %{"sitekey" => Hcaptcha.TestKeys.sitekey(), "size" => "invisible"}
           }
  end

  test "passes each attribute to the widget, escaped" do
    html =
      widget(
        id: "c",
        sitekey: "other",
        theme: "dark",
        tabindex: 2,
        hl: "fr",
        callback: "done",
        onload: "ready",
        class: "mt-2",
        nonce: ~s(a"b),
        "data-test": "x"
      )

    assert %{
             "src" => "https://js.hcaptcha.com/1/api.js?render=explicit&hl=fr",
             "callback" => "done",
             "onload" => "ready",
             "widget" => %{"sitekey" => "other", "theme" => "dark", "tabindex" => "2"}
           } = config(html)

    assert html =~ ~s(class="mt-2")
    assert html =~ ~s(data-test="x")
    assert html =~ ~s(<script nonce="a&quot;b">)
    assert html =~ ~s("nonce":"a\\"b")
  end

  test "escapes values that could close the script" do
    html = widget(id: "</script><script>x", theme: "</script>")

    assert length(Regex.scan(~r/<\/script>/, html)) == 1
    refute html =~ "<script>x"
  end

  test "raises when no sitekey resolves" do
    original = Application.fetch_env!(:hcaptcha, :public_key)
    Application.delete_env(:hcaptcha, :public_key)
    on_exit(fn -> Application.put_env(:hcaptcha, :public_key, original) end)

    assert_raise ArgumentError, ~r/no sitekey/, fn -> widget(id: "c") end
    assert widget(id: "c", sitekey: "given") =~ "given"
  end
end
