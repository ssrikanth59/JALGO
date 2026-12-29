from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models.actors import VerificationHistory
from app.models.platform import AuditLog, Notification
from app.websocket.manager import hub


def write_audit_log(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    actor_user_id: Optional[str] = None,
    actor_role: Optional[str] = None,
    previous_value: Optional[dict[str, Any]] = None,
    new_value: Optional[dict[str, Any]] = None,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> AuditLog:
    log = AuditLog(
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        previous_value=previous_value,
        new_value=new_value,
        reason=reason,
        ip_address=ip_address,
    )
    db.add(log)
    return log


def record_verification(
    db: Session,
    *,
    entity_type: str,
    entity_id: str,
    previous_status: Optional[str],
    new_status: str,
    reason: Optional[str] = None,
    reviewed_by: Optional[str] = None,
) -> VerificationHistory:
    row = VerificationHistory(
        entity_type=entity_type,
        entity_id=entity_id,
        previous_status=previous_status,
        new_status=new_status,
        reason=reason,
        reviewed_by=reviewed_by,
    )
    db.add(row)
    return row


def notify_user(
    db: Session,
    *,
    user_id: str,
    title: str,
    message: str,
    category: str = "GENERAL",
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        category=category,
        entity_type=entity_type,
        entity_id=entity_id,
    )
    db.add(notif)
    db.flush()
    hub.publish_sync(
        f"user:{user_id}",
        {
            "event": "notification",
            "data": {
                "id": notif.id,
                "title": title,
                "message": message,
                "category": category,
                "entity_type": entity_type,
                "entity_id": entity_id,
                "created_at": notif.created_at.isoformat() if notif.created_at else None,
            },
        },
    )
    return notif
