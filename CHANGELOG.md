# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

This release changes the configuration and the test mock. Read the migration notes below before you upgrade.

The library now needs Elixir 1.17 or later. Install it from Git with `{:hcaptcha, github: "A-World-For-Us/hcaptcha", branch: "master"}`: it is not published on Hex.

### Verification

`Hcaptcha.verify/2` no longer calls the API when the token is `nil` or empty. It returns `{:error, [:missing_input_response]}`, so a server can tell a blocked widget script from a bad token. With no secret configured, it returns `{:error, [:missing_input_secret]}`, also without a request.

Every API answer, JSON failure and network failure now gives an error tuple. Before, some of them raised a `CaseClauseError`. A bad option value, such as a `:remote_ip` that is not an IP, raises `ArgumentError`. The `Hcaptcha` module doc lists every error atom.

The IP is now sent as `remoteip`, the name the API reads. Before, the API ignored it. `:remote_ip` also accepts an `:inet` tuple, such as `conn.remote_ip`, and the new `:sitekey` option checks that the token was issued for that sitekey.

### HTTP client

Requests go through [Req](https://hex.pm/packages/req) (`~> 0.7`) instead of HTTPoison, which also removes `hackney` 1.x and its security advisories. The default URL is the documented `https://api.hcaptcha.com/siteverify`. Redirects are not followed and each request is sent once, so the secret goes only to the configured URL. `:timeout` sets both the connect and the receive timeout.

Transport options, such as a proxy, a connection pool or a test plug, go in the new `:req_options` key. A custom client implements the new `Hcaptcha.HttpClient` behaviour. The `:json_library` option is gone: Jason decodes the answer.

### Test mock

`Hcaptcha.Http.MockClient` never calls the network. Before, it sent every unknown token to the real API. It accepts the hCaptcha test token and `valid_response`, and only with the hCaptcha test secret. Other tokens return `:invalid_input_response` (it was `:"invalid-input-response"`). Any other secret, the old reCAPTCHA key included, returns `:mock_requires_test_secret`, so a mock left in production by mistake lets nobody through. The mock no longer sends `{:request_verification, body, options}` to the calling process.

`Hcaptcha.TestKeys` gives the hCaptcha test sitekey, secret and token.

### Configuration

`{:system, "VAR"}` values are no longer read: set the keys in `config/runtime.exs`. `Hcaptcha.Config` is removed. Read the sitekey with the new `Hcaptcha.public_key/0`.

### Template

In invisible mode, `Hcaptcha.Template.display/1` now listens only to the form that contains the widget. Before, it intercepted every form on the page, so a second form, or a multi-step LiveView form, was sent twice. It runs one challenge per submit and keeps the clicked button. Its listener runs in the capture phase on the form and stops the first, intercepted submit there, so bubbling listeners on the form see only the final submit, while capture listeners on `document` or `window` see every attempt. A submit before the hCaptcha script has loaded waits for it. If the script fails to load or is not ready within 10 seconds, or the challenge neither answers nor opens within 20 seconds, the form is sent without a token, so the server sees `:missing_input_response`. Before, the form was never sent. A script that loads after the 10 seconds still renders the widgets. Once the form is sent, the widget ignores further submits until the page loads again, so a double click sends one request. Use one widget per form.

The new `:nonce` option sets the CSP nonce on the inline script and on the script it adds. Every option is escaped in the HTML and in the script. The container has an `id`, no `h-captcha` class, and its settings in one `data-hcaptcha` JSON attribute that hCaptcha does not read. The new `:class` option sets its CSS class. The API script loads once per page with explicit render, and several widgets can share a page. `:onload` names a global function called once when the API is ready. Like `:hl`, the first widget on the page sets it.

### Component

New `Hcaptcha.Components.hcaptcha/1` component for HEEx, for forms posted to a controller and for LiveView `phx-submit` forms. In a LiveView, the `Hcaptcha` JavaScript hook runs the widget: with `size="invisible"` it runs the challenge on submit, and the token arrives in the params of the `phx-submit` event, with the same timeouts as the template. `phoenix_live_view` and `plug` are optional dependencies.

### Mock API

The new `:api_url` config sets the URL of the hCaptcha API script. The new `Hcaptcha.MockApi` plug serves a fake script for development: each challenge waits a delay, then answers with the test token.

### Migration

#### Template

A `:callback` must not submit the form any more: the template submits it after the callback, so the form would be sent twice. Remove any `<script src=".../api.js">` tag of your own from pages that use `display/1`, or hCaptcha renders the widget twice. CSS or JavaScript that selects `.h-captcha` must use a class set with `:class`. The hCaptcha `data-*` attributes of the container, `data-callback` included, are gone: the settings and the callback name go in `data-hcaptcha`. The global functions `hcaptchaCallback` and `onSubmit` are gone.

#### Mock secret

This is the only change the mock needs. `valid_response` and `invalid_response` still work.

```elixir
# Before
config :hcaptcha,
  http_client: Hcaptcha.Http.MockClient,
  secret: "6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe"

# After
config :hcaptcha,
  http_client: Hcaptcha.Http.MockClient,
  secret: "0x0000000000000000000000000000000000000000"
```

Dev defaults such as `System.get_env("HCAPTCHA_PRIVATE_KEY", "6LeIx...")` need the test secret too. The matching sitekey is `Hcaptcha.TestKeys.sitekey()`.

#### `{:system, "VAR"}`

```elixir
# Before, in config/config.exs
config :hcaptcha,
  public_key: {:system, "HCAPTCHA_PUBLIC_KEY"},
  secret: {:system, "HCAPTCHA_PRIVATE_KEY"}

# After, in config/runtime.exs
config :hcaptcha,
  public_key: System.fetch_env!("HCAPTCHA_PUBLIC_KEY"),
  secret: System.fetch_env!("HCAPTCHA_PRIVATE_KEY")
```

#### `Hcaptcha.Config`

```elixir
# Before
Hcaptcha.Config.get_env(:hcaptcha, :public_key)
Hcaptcha.Config.get_env(:hcaptcha, :other_key)

# After
Hcaptcha.public_key()
Application.get_env(:hcaptcha, :other_key)
```

#### HTTPoison and request checks in tests

Remove `config :hcaptcha, :json_library, ...`. A custom `:http_client` module needs `@behaviour Hcaptcha.HttpClient`; its callback is still `request_verification(body, options)`.

To check the request in a test, stub the API with `Req.Test`: set `config :hcaptcha, req_options: [plug: {Req.Test, Hcaptcha.Http}]`, add `{:plug, "~> 1.16", only: :test}` to your dependencies, and read the body in `Req.Test.stub(Hcaptcha.Http, fun)`.

## 0.1.0

State of the fork at the time it was taken from [sebastiangrebe/hcaptcha](https://github.com/sebastiangrebe/hcaptcha).

- `Hcaptcha.verify/2` checks a response token against the hCaptcha API with HTTPoison.
- `Hcaptcha.Template.display/1` renders the widget script and container, checkbox or invisible.
- `Hcaptcha.Http.MockClient` for tests without network access.
- Keys read from application config or from environment variables with `{:system, "VAR"}`.
