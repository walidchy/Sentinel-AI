# Application integrations

Register LifeOS and AutoSphere as separate applications in Sentinel AI if you own or administer them. Store each one-time credential in its own private Laravel environment configuration.

## Laravel

Set `SENTINEL_ENDPOINT` and `SENTINEL_INGEST_KEY` in each application's environment. Bind them into `config/services.php` under `sentinel.endpoint` and `sentinel.key`. From an authorized queued listener after authentication, pass a developer-defined route template and a generated event ID.

```php
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

$event = [
    'event_id' => (string) Str::uuid(),
    'timestamp' => now()->toISOString(),
    'event_type' => 'authentication',
    'route' => '/auth/login',
    'method' => 'POST',
    'status' => $accepted ? 200 : 401,
    'auth_result' => $accepted ? 'success' : 'failure',
];

Http::withToken(config('services.sentinel.key'))
    ->acceptJson()
    ->timeout(3)
    ->post(config('services.sentinel.endpoint'), $event)
    ->throw();
```

Point the endpoint to `http://127.0.0.1:8000/api/v1/ingest/events` for an application on the same laptop. Use the appropriate approved HTTPS endpoint for production. Generate a stable event ID before enqueueing if you want deduplication across delivery retries.

In LifeOS, suitable events include login outcomes or latency for a task endpoint. In AutoSphere, suitable events include authorized access outcomes and timing for vehicle inventory routes. Send application-defined route templates, response status, duration, and event type.

## Express and FastAPI

Use the same HTTP contract from a queued integration task. These examples send a fictional HTTP access event.

```javascript
await fetch(process.env.SENTINEL_ENDPOINT, {
  method: "POST",
  headers: {
    authorization: "Bearer " + process.env.SENTINEL_INGEST_KEY,
    "content-type": "application/json",
  },
  body: JSON.stringify({
    event_id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    event_type: "http",
    route: "/api/v1/orders",
    status: 200,
    duration_ms: 84,
  }),
  signal: AbortSignal.timeout(3000),
});
```

```python
import os
import uuid
from datetime import datetime, timezone
import httpx

with httpx.Client(timeout=3) as client:
    response = client.post(
        os.environ["SENTINEL_ENDPOINT"],
        headers={"Authorization": "Bearer " + os.environ["SENTINEL_INGEST_KEY"]},
        json={
            "event_id": str(uuid.uuid4()),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event_type": "http",
            "route": "/api/v1/orders",
            "status": 200,
            "duration_ms": 84,
        },
    )
    response.raise_for_status()
```

The API accepts up to 200 events as `{"events": [...]}` or a single event. Unknown fields are rejected. Sentinel normalizes route segments and stores a keyed pseudonym when `source_id` is supplied. Keep request bodies, query strings, cookies, tokens, customer identifiers, and arbitrary log messages outside telemetry. Use the Application details view to rotate or revoke a credential.
