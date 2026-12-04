# Application integrations

Register LifeOS and AutoSphere as separate applications in Sentinel AI. Give each its own private ingestion credential. The registration dialog can send a benign test event. Open the linked application event view to confirm its arrival. Set `SENTINEL_ENDPOINT` to `http://127.0.0.1:8000/api/v1/ingest/events` for development on the same laptop. Use the approved HTTPS endpoint when the applications run on another host.

Each example builds the payload from a route template, an operation outcome, and optional timing. Keep bodies, query strings, tokens, cookies, and customer identifiers outside telemetry. If the application sends a `source_id`, use an app-scoped pseudonym or an opaque reference authorized for monitoring. Sentinel stores a keyed pseudonym. `event_id` remains stable across retries so repeated submissions are deduplicated. The HTTP endpoint accepts a single event or up to 200 in `{"events":[...]}`.

## Laravel for LifeOS and AutoSphere

Bind the endpoint and key into `config/services.php` under `sentinel.endpoint` and `sentinel.key`. Use your existing asynchronous queue worker, with a queue dedicated to optional telemetry. The login listener can enqueue the event below. AutoSphere can use the same job with a developer-defined inventory route template and an HTTP or authorization event.

```php
use Illuminate\Support\Str;

try {
    DeliverSentinelEvent::dispatch([
        'event_id' => (string) Str::uuid(),
        'timestamp' => now()->toISOString(),
        'event_type' => 'authentication',
        'route' => '/auth/login',
        'method' => 'POST',
        'status' => $accepted ? 200 : 401,
        'auth_result' => $accepted ? 'success' : 'failure',
    ])->onQueue('telemetry')->afterCommit();
} catch (\Throwable $error) {
    // Count the dropped event in local metrics without logging the payload or key.
}
```

```php
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

final class DeliverSentinelEvent implements ShouldQueue
{
    use Queueable;

    public int $tries = 2;
    public int $backoff = 5;
    public int $timeout = 4;

    public function __construct(public readonly array $event) {}

    public function handle(): void
    {
        try {
            $response = Http::withToken(config('services.sentinel.key'))
                ->acceptJson()
                ->withoutRedirecting()
                ->connectTimeout(1)
                ->timeout(2)
                ->post(config('services.sentinel.endpoint'), $this->event);

            if ($response->status() === 429 || $response->serverError()) {
                $this->release(5);
            }
        } catch (ConnectionException) {
            $this->release(5);
        }
    }
}
```

Use a queue backend with a bounded connection timeout and configure the worker retry timeout above the job timeout. Operate the telemetry queue within the same size and retention limits as other noncritical jobs.

## Express

Create a single bounded sender per process. Emit after the application has decided the response. Define each route template at its registration point.

```javascript
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

const endpoint = process.env.SENTINEL_ENDPOINT;
const key = process.env.SENTINEL_INGEST_KEY;
const queue = [];
let sending = false;

export function emitInventoryStatus(status, durationMs) {
  if (!endpoint || !key || queue.length >= 128) return false;
  queue.push({
    event_id: randomUUID(),
    timestamp: new Date().toISOString(),
    event_type: 'http',
    method: 'GET',
    route: '/api/v1/inventory',
    status,
    duration_ms: durationMs,
  });
  if (!sending) {
    sending = true;
    setImmediate(() => void drain());
  }
  return true;
}

async function drain() {
  try {
    while (queue.length) {
      const body = JSON.stringify(queue.shift());
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            redirect: 'error',
            headers: {authorization: 'Bearer ' + key, 'content-type': 'application/json'},
            body,
            signal: AbortSignal.timeout(1500),
          });
          await response.body?.cancel();
          if (response.status !== 429 && response.status < 500) break;
        } catch {
          // The telemetry request has its own timeout.
        }
        if (attempt === 0) await delay(1000);
      }
    }
  } finally {
    sending = false;
  }
}
```

## FastAPI

Create the client and serial sender in the application's existing lifespan. Run `emit_orders_status` on the application's event loop. The queue stays in memory and discards pending telemetry on shutdown.

```python
import asyncio
import os
import uuid
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone

import httpx

queue = asyncio.Queue(maxsize=128)

def emit_orders_status(status: int, duration_ms: float) -> bool:
    event = {
        "event_id": str(uuid.uuid4()),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "event_type": "http",
        "route": "/api/v1/orders",
        "method": "GET",
        "status": status,
        "duration_ms": duration_ms,
    }
    try:
        queue.put_nowait(event)
    except asyncio.QueueFull:
        return False
    return True

async def send_events(client, endpoint):
    while True:
        event = await queue.get()
        try:
            for attempt in range(2):
                try:
                    async with asyncio.timeout(2):
                        response = await client.post(endpoint, json=event)
                    if response.status_code != 429 and response.status_code < 500:
                        break
                except (httpx.HTTPError, TimeoutError):
                    pass
                if attempt == 0:
                    await asyncio.sleep(1)
        finally:
            queue.task_done()

@asynccontextmanager
async def telemetry_sender():
    endpoint = os.getenv("SENTINEL_ENDPOINT")
    key = os.getenv("SENTINEL_INGEST_KEY")
    if not endpoint or not key:
        yield
        return
    async with httpx.AsyncClient(
        headers={"Authorization": "Bearer " + key},
        timeout=1.5,
        follow_redirects=False,
    ) as client:
        sender = asyncio.create_task(send_events(client, endpoint))
        try:
            yield
        finally:
            sender.cancel()
            with suppress(asyncio.CancelledError):
                await sender
```

Wrap the FastAPI lifespan in `async with telemetry_sender():` and yield from inside it. Each emitter returns whether it accepted the event for delivery. Use that return value for a local counter when the buffer is full.

## Analyst import

The Event explorer accepts structured sanitized JSON or CSV files of up to 200 events for an authorized application. Imported events go through the same timestamp validation, deduplication, analysis, and auditing as API ingestion. Dataset imports in ML Studio support labels and train on versioned snapshots. Use the application details page to rotate or revoke an integration credential.
