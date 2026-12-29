import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.constants import PaymentMethod, PaymentStatus
from app.database.session import get_db
from app.models.finance import Payment
from app.models.orders import Order
from app.permissions.dependencies import CurrentPrincipal, get_current_principal
from app.services.audit import write_audit_log
from app.services.integrations import (
    IntegrationNotConfiguredError,
    create_razorpay_order,
    verify_razorpay_payment_signature,
    verify_razorpay_webhook_signature,
)

router = APIRouter(prefix="/payments", tags=["Payments (Razorpay & COD)"])


class RazorpayInitRequest(BaseModel):
    order_id: str


class RazorpayVerifyRequest(BaseModel):
    order_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


@router.post("/razorpay/create-order")
def init_razorpay_payment(
    payload: RazorpayInitRequest,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if not (principal.is_admin or order.shop_id == principal.shop_id):
        raise HTTPException(status_code=403, detail="Not authorized for this order")

    try:
        rzp_order = create_razorpay_order(
            amount_inr=order.total_amount,
            receipt=order.order_number,
            notes={"order_id": order.id, "shop_id": order.shop_id},
        )
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    payment = db.query(Payment).filter(Payment.order_id == order.id).first()
    if not payment:
        payment = Payment(
            order_id=order.id, shop_id=order.shop_id,
            payment_method=PaymentMethod.ONLINE_RAZORPAY.value,
            amount=order.total_amount, provider="RAZORPAY",
        )
        db.add(payment)
    payment.provider_order_id = rzp_order["id"]
    payment.status = PaymentStatus.INITIATED.value
    order.payment_status = PaymentStatus.INITIATED.value
    db.commit()
    return {"razorpay_order_id": rzp_order["id"], "amount": rzp_order["amount"], "currency": rzp_order["currency"]}


@router.post("/razorpay/verify")
def verify_razorpay_payment(
    payload: RazorpayVerifyRequest,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    """Server-side HMAC signature verification — never trusts frontend payment success claims alone."""
    try:
        valid = verify_razorpay_payment_signature(
            payload.razorpay_order_id, payload.razorpay_payment_id, payload.razorpay_signature
        )
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    if not valid:
        raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature")

    payment = db.query(Payment).filter(Payment.provider_order_id == payload.razorpay_order_id).first()
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not payment or not order:
        raise HTTPException(status_code=404, detail="Payment or order not found")

    now = datetime.now(timezone.utc)
    payment.provider_payment_id = payload.razorpay_payment_id
    payment.provider_signature = payload.razorpay_signature
    payment.status = PaymentStatus.PAID.value
    payment.paid_at = now
    order.payment_status = PaymentStatus.PAID.value

    write_audit_log(
        db, action="PAYMENT_VERIFIED", entity_type="PAYMENT", entity_id=payment.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"provider_payment_id": payload.razorpay_payment_id, "amount": payment.amount},
    )
    db.commit()
    return {"verified": True, "status": PaymentStatus.PAID.value}


@router.post("/razorpay/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str = Header(..., alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    try:
        valid = verify_razorpay_webhook_signature(raw_body, x_razorpay_signature)
    except IntegrationNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    if not valid:
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    data = json.loads(raw_body.decode("utf-8"))
    event = data.get("event")
    entity = (((data.get("payload") or {}).get("payment") or {}).get("entity")) or {}
    rzp_order_id = entity.get("order_id")
    rzp_payment_id = entity.get("id")

    if rzp_order_id:
        payment = db.query(Payment).filter(Payment.provider_order_id == rzp_order_id).first()
        if payment:
            if event in {"payment.captured", "order.paid"}:
                payment.status = PaymentStatus.PAID.value
                payment.provider_payment_id = rzp_payment_id
                payment.webhook_verified = True
                payment.paid_at = datetime.now(timezone.utc)
                order = db.query(Order).filter(Order.id == payment.order_id).first()
                if order:
                    order.payment_status = PaymentStatus.PAID.value
            elif event == "payment.failed":
                payment.status = PaymentStatus.FAILED.value
            db.commit()
    return {"received": True, "event": event}


@router.post("/cod/{order_id}/confirm")
def confirm_cod_payment(
    order_id: str,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if not (principal.is_admin or order.shop_id == principal.shop_id or order.assigned_driver_id == principal.driver_id):
        raise HTTPException(status_code=403, detail="Not authorized to confirm cash collection")
    if order.payment_method != PaymentMethod.CASH_ON_DELIVERY.value:
        raise HTTPException(status_code=400, detail="Order is not a Cash on Delivery order")

    payment = db.query(Payment).filter(Payment.order_id == order.id).first()
    now = datetime.now(timezone.utc)
    if payment:
        payment.status = PaymentStatus.PAID.value
        payment.paid_at = now
    order.payment_status = PaymentStatus.PAID.value
    write_audit_log(
        db, action="COD_PAYMENT_CONFIRMED", entity_type="ORDER", entity_id=order.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"amount": order.total_amount},
    )
    db.commit()
    return {"status": PaymentStatus.PAID.value}
