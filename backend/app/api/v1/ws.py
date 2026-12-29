from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.security import decode_token
from app.database.session import SessionLocal
from app.models.auth import User
from app.models.orders import Order
from app.permissions.dependencies import resolve_principal
from app.websocket.manager import hub

router = APIRouter(prefix="/ws", tags=["Real-Time WebSockets"])


def _authenticate_ws(token: str):
    payload = decode_token(token)
    if not payload or payload.get("type") != "access" or not payload.get("sub"):
        return None
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == payload["sub"]).first()
        if not user:
            return None
        return resolve_principal(db, user)
    finally:
        db.close()


@router.websocket("/admin/live")
async def ws_admin_live(websocket: WebSocket, token: str = Query(...)):
    principal = _authenticate_ws(token)
    if not principal or not principal.is_admin:
        await websocket.close(code=1008)
        return
    await hub.connect("admin:live", websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await hub.disconnect("admin:live", websocket)


@router.websocket("/shop/{shop_id}")
async def ws_shop_live(websocket: WebSocket, shop_id: str, token: str = Query(...)):
    principal = _authenticate_ws(token)
    if not principal or not (principal.is_admin or principal.shop_id == shop_id):
        await websocket.close(code=1008)
        return
    channel = f"shop:{shop_id}"
    await hub.connect(channel, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await hub.disconnect(channel, websocket)


@router.websocket("/notifications")
async def ws_notifications(websocket: WebSocket, token: str = Query(...)):
    principal = _authenticate_ws(token)
    if not principal:
        await websocket.close(code=1008)
        return
    channel = f"user:{principal.user.id}"
    await hub.connect(channel, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await hub.disconnect(channel, websocket)


@router.websocket("/track/{tracking_token}")
async def ws_customer_track(websocket: WebSocket, tracking_token: str):
    db = SessionLocal()
    try:
        exists = db.query(Order.id).filter(Order.tracking_token == tracking_token).first()
    finally:
        db.close()
    if not exists:
        await websocket.close(code=1008)
        return
    channel = f"track:{tracking_token}"
    await hub.connect(channel, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await hub.disconnect(channel, websocket)
