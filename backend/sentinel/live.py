"""Process-local wakeups for the single-worker API. Events stay in PostgreSQL."""

import asyncio
from threading import Lock

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from .security import context

router = APIRouter(prefix="/api/v1")
subscriptions = {}
guard = Lock()


def notify(workspace):
    with guard:
        for loop, wake in subscriptions.get(workspace, {}).values():
            if not loop.is_closed():
                loop.call_soon_threadsafe(wake.set)


@router.get("/live/events")
async def stream(c=Depends(context)):
    workspace = c.ws.id
    c.db.rollback()  # Return the connection to its pool before holding the HTTP stream.
    wake = asyncio.Event()
    token = object()
    with guard:
        if (
            sum(map(len, subscriptions.values())) >= 64
            or len(subscriptions.get(workspace, {})) >= 12
        ):
            raise HTTPException(
                429, "Live connection limit reached. Polling remains available."
            )
        subscriptions.setdefault(workspace, {})[token] = (
            asyncio.get_running_loop(),
            wake,
        )

    async def changes():
        try:
            yield "event: ready\ndata: refresh\n\n"
            # Reauthorize regularly. A reconnect always triggers a fresh scoped query.
            deadline = asyncio.get_running_loop().time() + 55
            while (remaining := deadline - asyncio.get_running_loop().time()) > 0:
                try:
                    await asyncio.wait_for(wake.wait(), timeout=min(15, remaining))
                except TimeoutError:
                    yield ": heartbeat\n\n"
                else:
                    wake.clear()
                    yield "event: changed\ndata: refresh\n\n"
                    await asyncio.sleep(0.5)
        finally:
            with guard:
                subscriptions[workspace].pop(token, None)
                if not subscriptions[workspace]:
                    del subscriptions[workspace]

    return StreamingResponse(
        changes(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )
