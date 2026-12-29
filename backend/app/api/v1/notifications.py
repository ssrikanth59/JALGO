from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.constants import ADMIN_ROLES
from app.database.session import get_db
from app.models.auth import Role, User, UserRoleAssignment
from app.models.platform import Complaint, Notification
from app.permissions.dependencies import CurrentPrincipal, get_current_principal
from app.services.audit import notify_user

router = APIRouter(prefix="/notifications", tags=["Notifications & Support"])


class SupportTicketCreate(BaseModel):
    category: str = "OTHER"
    subject: str
    description: str
    order_id: Optional[str] = None


@router.get("")
def list_notifications(principal: CurrentPrincipal = Depends(get_current_principal), db: Session = Depends(get_db)):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == principal.user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    unread = db.query(func.count(Notification.id)).filter(
        Notification.user_id == principal.user.id, Notification.is_read.is_(False)
    ).scalar() or 0
    return {
        "unread_count": unread,
        "items": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "category": n.category,
                "entity_type": n.entity_type,
                "entity_id": n.entity_id,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in rows
        ],
    }


@router.post("/{notif_id}/read")
def mark_read(
    notif_id: str,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == principal.user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.is_read = True
    n.read_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": n.id, "is_read": True}


@router.post("/read-all")
def mark_all_read(principal: CurrentPrincipal = Depends(get_current_principal), db: Session = Depends(get_db)):
    db.query(Notification).filter(
        Notification.user_id == principal.user.id, Notification.is_read.is_(False)
    ).update({"is_read": True, "read_at": datetime.now(timezone.utc)})
    db.commit()
    return {"ok": True}


@router.get("/complaints/mine")
def list_my_complaints(principal: CurrentPrincipal = Depends(get_current_principal), db: Session = Depends(get_db)):
    rows = (
        db.query(Complaint)
        .filter(Complaint.raised_by_user_id == principal.user.id)
        .order_by(Complaint.created_at.desc())
        .all()
    )
    return [
        {
            "id": c.id,
            "category": c.category,
            "subject": c.subject,
            "description": c.description,
            "status": c.status,
            "resolution_notes": c.resolution_notes,
            "created_at": c.created_at.isoformat(),
        }
        for c in rows
    ]


@router.post("/complaints", status_code=201)
def create_support_ticket(
    payload: SupportTicketCreate,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    """Unified endpoint so Shop Owners, Drivers, and Staff can reach Admin directly."""
    c = Complaint(
        raised_by_user_id=principal.user.id,
        raised_by_role=principal.primary_role(),
        shop_id=principal.shop_id,
        driver_id=principal.driver_id,
        order_id=payload.order_id,
        category=payload.category,
        subject=payload.subject,
        description=payload.description,
    )
    db.add(c)
    db.flush()

    admin_ids = (
        db.query(User.id)
        .join(UserRoleAssignment, UserRoleAssignment.user_id == User.id)
        .join(Role, Role.id == UserRoleAssignment.role_id)
        .filter(Role.code.in_(ADMIN_ROLES))
        .distinct()
        .all()
    )
    for (uid,) in admin_ids:
        notify_user(
            db,
            user_id=uid,
            title=f"New Support Ticket ({c.raised_by_role})",
            message=f"{principal.user.full_name}: {c.subject}",
            category="SUPPORT",
            entity_type="COMPLAINT",
            entity_id=c.id,
        )
    db.commit()
    return {"id": c.id, "status": c.status}
