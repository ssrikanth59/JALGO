from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.session import get_db
from app.models.orders import DeliveryRoute, Order
from app.permissions.dependencies import CurrentPrincipal, get_current_principal
from app.services.integrations import (
    IntegrationNotConfiguredError,
    google_compute_route,
    google_geocode,
    google_place_details,
    google_places_autocomplete,
)

router = APIRouter(prefix="/maps", tags=["Google Maps & Address"])


class RouteRequest(BaseModel):
    origin_lat: float
    origin_lng: float
    dest_lat: float
    dest_lng: float
    order_id: Optional[str] = None


@router.get("/status")
def maps_status():
    return {
        "google_maps_configured": bool(settings.GOOGLE_MAPS_API_KEY),
        "google_routes_configured": bool(settings.GOOGLE_ROUTES_API_KEY or settings.GOOGLE_MAPS_API_KEY),
        "default_center": {"lat": 17.3850, "lng": 78.4867, "city": settings.DEFAULT_CITY},
    }


@router.get("/autocomplete")
async def places_autocomplete(
    q: str = Query(..., min_length=2),
    lat: Optional[float] = None,
    lng: Optional[float] = None,
):
    try:
        return await google_places_autocomplete(q, lat=lat, lng=lng)
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.get("/place/{place_id}")
async def place_details(place_id: str):
    try:
        return await google_place_details(place_id)
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.get("/geocode")
async def geocode(address: Optional[str] = None, lat: Optional[float] = None, lng: Optional[float] = None):
    try:
        return await google_geocode(address=address, lat=lat, lng=lng)
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/route")
async def compute_route(
    payload: RouteRequest,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    try:
        data = await google_compute_route(
            payload.origin_lat, payload.origin_lng, payload.dest_lat, payload.dest_lng
        )
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    routes = data.get("routes") or []
    if not routes:
        return {"routes": []}
    first = routes[0]
    dur_str = first.get("duration", "0s")
    duration_seconds = int(str(dur_str).rstrip("s")) if str(dur_str).endswith("s") else None
    distance_meters = first.get("distanceMeters")
    polyline = (first.get("polyline") or {}).get("encodedPolyline")

    if payload.order_id:
        order = db.query(Order).filter(Order.id == payload.order_id).first()
        if order:
            route = DeliveryRoute(
                order_id=order.id,
                origin_lat=payload.origin_lat,
                origin_lng=payload.origin_lng,
                destination_lat=payload.dest_lat,
                destination_lng=payload.dest_lng,
                distance_meters=distance_meters,
                duration_seconds=duration_seconds,
                encoded_polyline=polyline,
                provider="GOOGLE_ROUTES",
            )
            db.add(route)
            db.commit()

    return {
        "distance_meters": distance_meters,
        "duration_seconds": duration_seconds,
        "encoded_polyline": polyline,
        "provider": "GOOGLE_ROUTES",
    }
