defmodule Hcaptcha.MockApiTest do
  use ExUnit.Case, async: false

  import Plug.Test

  alias Hcaptcha.MockApi

  test "serves the fake script with the test token on its path, and passes other requests" do
    options = MockApi.init([])

    conn = MockApi.call(conn(:get, "/hcaptcha/api.js?delay=10"), options)

    assert conn.halted
    assert conn.status == 200
    assert Plug.Conn.get_resp_header(conn, "content-type") == ["text/javascript; charset=utf-8"]
    assert conn.resp_body =~ Hcaptcha.TestKeys.token()
    refute conn.resp_body =~ "__CONFIG__"

    refute MockApi.call(conn(:get, "/other"), options).halted
    refute MockApi.call(conn(:post, "/hcaptcha/api.js"), options).halted
    assert MockApi.call(conn(:get, "/fake.js"), MockApi.init(path: "/fake.js")).halted
  end

  test "the widgets load the script from :api_url, with its own query kept" do
    on_exit(fn -> Application.delete_env(:hcaptcha, :api_url) end)
    Application.put_env(:hcaptcha, :api_url, "/hcaptcha/api.js?delay=500")

    assert Hcaptcha.Template.api_url(hl: "fr") ==
             "/hcaptcha/api.js?delay=500&render=explicit&hl=fr"
  end
end
