import asyncio
import json
import logging
from typing import Dict, Set

from fastapi import WebSocket

from app.core.config import settings

logger = logging.getLogger(__name__)


class RealtimeHub:
    """Broadcasts live events across authorized WebSocket channels.
    Uses Redis Pub/Sub when reachable; gracefully falls back to in-process broadcast
    for single-instance local development without Redis running.
    """

    def __init__(self) -> None:
        self._channels: Dict[str, Set[WebSocket]] = {}
        self._redis_available: bool = False
        self._redis_client = None
        self._lock = asyncio.Lock()

    async def init_redis(self) -> None:
        try:
            import redis.asyncio as aioredis
            client = aioredis.from_url(settings.REDIS_URL, decode_responses=True, socket_connect_timeout=1)
            await client.ping()
            self._redis_client = client
            self._redis_available = True
            logger.info("RealtimeHub connected to Redis Pub/Sub at %s", settings.REDIS_URL)
        except Exception as exc:
            self._redis_available = False
            self._redis_client = None
            logger.warning("Redis unavailable (%s); using in-process WebSocket hub for local dev", exc)

    async def connect(self, channel: str, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._channels.setdefault(channel, set()).add(websocket)

    async def disconnect(self, channel: str, websocket: WebSocket) -> None:
        async with self._lock:
            conns = self._channels.get(channel)
            if conns:
                conns.discard(websocket)
                if not conns:
                    self._channels.pop(channel, None)

    async def publish(self, channel: str, event: dict) -> None:
        payload = json.dumps(event, default=str)
        if self._redis_available and self._redis_client is not None:
            try:
                await self._redis_client.publish(f"jalgo:{channel}", payload)
            except Exception:
                self._redis_available = False

        # Deliver to locally connected sockets on this worker
        async with self._lock:
            sockets = list(self._channels.get(channel, set()))
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                conns = self._channels.get(channel)
                if conns:
                    for ws in dead:
                        conns.discard(ws)

    def publish_sync(self, channel: str, event: dict) -> None:
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.publish(channel, event))
        except RuntimeError:
            pass

    @property
    def redis_connected(self) -> bool:
        return self._redis_available


hub = RealtimeHub()
