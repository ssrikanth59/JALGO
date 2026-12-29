from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.session import get_db
from app.models.actors import DriverProfile, ServiceArea, ShopProfile
from app.models.orders import DeliveryRoute, DeliveryStatusHistory, Order
from app.models.platform import WebsiteSetting

router = APIRouter(prefix="/public", tags=["Public & Customer Tracking"])


@router.get("/website")
def get_public_website_config(db: Session = Depends(get_db)):
    rows = db.query(WebsiteSetting).all()
    return {
        "settings": {r.key: r.value for r in rows},
        "service_areas": [
            {
                "id": a.id,
                "name": a.name,
                "city": a.city,
                "state": a.state,
                "pin_codes": a.pin_codes,
                "center_lat": a.center_lat,
                "center_lng": a.center_lng,
            }
            for a in db.query(ServiceArea).filter(ServiceArea.is_active.is_(True)).all()
        ],
        "integrations": {
            "google_maps": bool(settings.GOOGLE_MAPS_API_KEY),
            "razorpay": bool(settings.RAZORPAY_KEY_ID),
            "msg91": bool(settings.MSG91_AUTH_KEY and settings.MSG91_OTP_TEMPLATE_ID),
        },
        "default_region": {
            "city": settings.DEFAULT_CITY,
            "state": settings.DEFAULT_STATE,
            "country": settings.DEFAULT_COUNTRY,
        },
    }


@router.get("/track/{tracking_token}")
def track_order_public(tracking_token: str, db: Session = Depends(get_db)):
    """Secure customer tracking endpoint keyed by unguessable tracking_token."""
    order = db.query(Order).filter(Order.tracking_token == tracking_token).first()
    if not order:
        raise HTTPException(status_code=404, detail="Tracking link not found or expired")

    shop = db.query(ShopProfile).filter(ShopProfile.id == order.shop_id).first()
    driver = (
        db.query(DriverProfile).filter(DriverProfile.id == order.assigned_driver_id).first()
        if order.assigned_driver_id
        else None
    )
    history = (
        db.query(DeliveryStatusHistory)
        .filter(DeliveryStatusHistory.order_id == order.id)
        .order_by(DeliveryStatusHistory.created_at.asc())
        .all()
    )
    route = (
        db.query(DeliveryRoute)
        .filter(DeliveryRoute.order_id == order.id)
        .order_by(DeliveryRoute.updated_at.desc())
        .first()
    )

    # Share live driver GPS only while delivery is active
    show_live_gps = (
        driver is not None
        and driver.is_sharing_location
        and order.status in {"ACCEPTED", "REACHED_SHOP", "PICKED_UP", "OUT_FOR_DELIVERY", "REACHED_CUSTOMER"}
    )

    return {
        "order_number": order.order_number,
        "status": order.status,
        "total_cans_qty": order.total_cans_qty,
        "delivery_address": {
            "full_address": order.delivery_address_text,
            "locality": order.locality,
            "city": order.city,
            "state": order.state,
            "pin_code": order.pin_code,
            "latitude": order.delivery_lat,
            "longitude": order.delivery_lng,
        },
        "shop": {
            "shop_name": shop.shop_name if shop else None,
            "city": shop.city if shop else None,
            "latitude": shop.latitude if shop else None,
            "longitude": shop.longitude if shop else None,
        },
        "driver": {
            "name": driver.full_name,
            "latitude": driver.current_lat if show_live_gps else None,
            "longitude": driver.current_lng if show_live_gps else None,
            "last_location_at": driver.last_location_at.isoformat() if (show_live_gps and driver.last_location_at) else None,
            "tracking_active": show_live_gps,
        } if driver else None,
        "route": {
            "distance_meters": route.distance_meters,
            "duration_seconds": route.duration_seconds,
            "encoded_polyline": route.encoded_polyline,
        } if route else None,
        "timeline": [
            {
                "status": h.new_status,
                "note": h.note,
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in history
        ],
        "delivered_at": order.delivered_at.isoformat() if order.delivered_at else None,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
    }
