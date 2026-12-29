from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from app.api.v1 import admin, auth, documents, driver, maps, notifications, payments, public, shop, ws
from app.core.config import settings
from app.database.bootstrap import seed_rbac_and_defaults
from app.database.session import Base, SessionLocal, engine
from app.websocket.manager import hub

limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure schema exists in dev/SQLite mode; in production run `alembic upgrade head`.
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_rbac_and_defaults(db)
    finally:
        db.close()
    await hub.init_redis()
    yield


app = FastAPI(
    title="JalGo API",
    description="Smart Water Delivery, Shop Management & Real-Time Logistics Platform",
    version="1.0.0",
    lifespan=lifespan,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

origins = settings.cors_origins_list
allow_all = "*" in origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allow_all else origins,
    allow_credentials=not allow_all,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["System"])
def health_check():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "redis_connected": hub.redis_connected,
        "integrations": settings.integration_status(),
    }


API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(public.router, prefix=API_PREFIX)
app.include_router(maps.router, prefix=API_PREFIX)
app.include_router(documents.router, prefix=API_PREFIX)
app.include_router(shop.router, prefix=API_PREFIX)
app.include_router(driver.router, prefix=API_PREFIX)
app.include_router(admin.router, prefix=API_PREFIX)
app.include_router(payments.router, prefix=API_PREFIX)
app.include_router(notifications.router, prefix=API_PREFIX)
app.include_router(ws.router, prefix=API_PREFIX)
