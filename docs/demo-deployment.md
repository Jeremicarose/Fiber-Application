# Free public demonstration

This demo keeps SQLite on your computer and exposes only the demonstration web app
through a temporary Cloudflare URL. No paid service or database migration is required.
It is suitable for a short judge review, not continuous business hosting.

## Start

Use Node 22.13+ and install the official
[Cloudflare tunnel client](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
Then run:

```sh
npm ci
npm run build
npm run demo:serve
```

If the client is outside PATH, set `CLOUDFLARED_PATH` to its executable. In this workspace,
the verified client is already at `artifacts/tools/cloudflared` and is found automatically.

The launcher prints the public app and documentation URLs. Login details are saved in
`artifacts/public-demo/access.txt` with restricted file permissions. Share Finance and
Approver access privately with judges. Keep the Owner account private.

## What is hosted

- The built application and simple guide at `/docs/`.
- A separate SQLite database under `artifacts/public-demo/`, containing clearly fictional
  demonstration records. Login opens Demo records automatically.
- Existing business data, private node configuration, and keys are not copied into the demo.
- Payment-execution endpoints are blocked. No bank or testnet transfers can be sent by this
  hosted demo. The controlled local Fiber proof is described separately in the documentation.
- Keyway is shown as an integration awaiting configuration. No app ID or working wallet
  onboarding is fabricated.

## Availability

Leave the process, computer and internet connection running while judges use the URL.
On macOS the launcher prevents idle sleep while running; closing the lid can still interrupt it.
Press Ctrl+C to stop. The local database survives, but restarting creates a new public URL.
Update the submission URL if it changes. Cloudflare provides no uptime guarantee for Quick Tunnels.

## Why not Supabase today?

The app uses Node's synchronous `DatabaseSync`, SQLite migrations and synchronous transaction
callbacks. PostgreSQL requires SQL changes and an asynchronous database/transaction adapter,
followed by payment, session and duplicate-submission regression testing. It is a valid future
migration, not a safe last-minute connection-string change.

For continuous hosting, migrate deliberately or use a persistent server. Do not put the
business SQLite file on a free host's temporary filesystem and describe it as durable storage.
