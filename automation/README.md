# n8n automation (optional)

n8n is an orchestration layer only. Discovery, auditing, scoring, pitch writing, suppression, and sending stay inside LocalLead AI.

## Start

1. Start LocalLead AI first: run `start.bat`, or `cd backend` then `npm start`.
2. Start the automation stack from the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\automation\start-n8n.ps1
```

3. Open <http://localhost:5678>.

The script starts a small host bridge first, then the n8n container. It opens the n8n UI. The bridge only listens on the WSL/Docker interface and forwards to LocalLead on `127.0.0.1:5000`.

To stop both:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\automation\stop-n8n.ps1
```

## Included workflow

`locallead-health.workflow.json` is already imported and published in the current n8n volume. It is a read-only smoke test:

```text
GET webhook /webhook/locallead-health
  -> GET http://locallead.host:5001/api/stats
  -> validate the response
  -> return JSON
```

Run it with:

```powershell
Invoke-RestMethod http://localhost:5678/webhook/locallead-health
```

Expected shape:

```json
{"ok":true,"totalDiscovered":80,"pitchesReady":22,"contactedCount":0,"averageScore":50}
```

Counts change as the app discovers leads. The workflow never sends email or WhatsApp and never changes lead status.

If you create a fresh n8n volume, set up the owner account, then import the workflow file from **Workflows -> Import from File** and publish it.

## Security

- n8n is bound to `127.0.0.1:5678`; do not expose it through a router, tunnel, or public reverse proxy.
- The bridge is bound to the WSL interface only, not to the LAN.
- The LocalLead API has no authentication. Keep ports `5000`, `5001`, and `5678` local.
- Do not call `/api/leads/:id/email` or `/api/leads/:id/whatsapp` from an automation without adding authentication and an approval step first. Those endpoints can send or mark outreach.
- Docker Desktop must be running. If the WSL address changes, `start-n8n.ps1` detects it and recreates the container host alias.

## Files

| File | Purpose |
| --- | --- |
| `start-n8n.ps1` | Starts the bridge and n8n, opens the UI |
| `stop-n8n.ps1` | Stops n8n and only the LocalLead bridge process |
| `n8n-bridge.cjs` | Forwards the WSL interface to LocalLead loopback |
| `locallead-health.workflow.json` | Importable read-only health workflow |