from datetime import datetime, timedelta, timezone

from celery import Celery

from app.core.config import settings
from app.database.session import SessionLocal
from app.models.orders import DeliveryLocation

celery_app = Celery(
    "jalgo",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="Asia/Kolkata",
    enable_utc=True,
)


@celery_app.task(name="jalgo.prune_old_gps_locations")
def prune_old_gps_locations() -> dict:
    db = SessionLocal()
    try:
        cutoff = datetime.now(timezone.utc) - timedelta(days=settings.GPS_RETENTION_DAYS)
        deleted = (
            db.query(DeliveryLocation)
            .filter(DeliveryLocation.recorded_at < cutoff)
            .delete(synchronize_session=False)
        )
        db.commit()
        return {"deleted": deleted, "cutoff": cutoff.isoformat()}
    finally:
        db.close()
