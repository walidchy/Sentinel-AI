/** The same integrations as docs/INTEGRATION.md, cut to the lines that build an event. */
export const snippets=[
  {name:'HTTP',file:'terminal',code:`curl -X POST "$SENTINEL_ENDPOINT" \\
  -H "Authorization: Bearer $SENTINEL_INGEST_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "event_id": "9f0c2a4e-login-7731",
    "timestamp": "2026-12-23T17:27:04Z",
    "event_type": "authentication",
    "route": "/auth/login",
    "method": "POST",
    "status": 401,
    "auth_result": "failure",
    "duration_ms": 87
  }'`},
  {name:'Laravel',file:'RecordLogin.php',code:`DeliverSentinelEvent::dispatch([
    'event_id' => (string) Str::uuid(),
    'timestamp' => now()->toISOString(),
    'event_type' => 'authentication',
    'route' => '/auth/login',
    'method' => 'POST',
    'status' => $accepted ? 200 : 401,
    'auth_result' => $accepted ? 'success' : 'failure',
])->onQueue('telemetry')->afterCommit();`},
  {name:'Express',file:'telemetry.js',code:`queue.push({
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
}`},
  {name:'FastAPI',file:'telemetry.py',code:`event = {
    "event_id": str(uuid.uuid4()),
    "timestamp": datetime.now(timezone.utc).isoformat(),
    "event_type": "http",
    "route": "/api/v1/orders",
    "method": "GET",
    "status": status,
    "duration_ms": duration_ms,
}
queue.put_nowait(event)`},
]
