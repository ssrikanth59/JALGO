from typing import Optional

from sqlalchemy.orm import Session

from app.models.finance import CommissionRule, DriverEarning
from app.models.orders import DeliveryAssignment, Order


def get_active_commission_rule(db: Session, shop_id: Optional[str] = None) -> Optional[CommissionRule]:
    if shop_id:
        shop_rule = (
            db.query(CommissionRule)
            .filter(CommissionRule.scope == "SHOP", CommissionRule.shop_id == shop_id, CommissionRule.is_active.is_(True))
            .order_by(CommissionRule.effective_from.desc())
            .first()
        )
        if shop_rule:
            return shop_rule
    return (
        db.query(CommissionRule)
        .filter(CommissionRule.scope == "GLOBAL", CommissionRule.is_active.is_(True))
        .order_by(CommissionRule.effective_from.desc())
        .first()
    )


def estimate_driver_earning(db: Session, order: Order) -> tuple[float, float, float, float, Optional[str]]:
    rule = get_active_commission_rule(db, order.shop_id)
    if not rule:
        return 0.0, 0.0, 0.0, 0.0, None
    base = float(rule.driver_base_pay)
    per_can = float(rule.driver_per_can_pay) * int(order.total_cans_qty or 0)
    comm = round((float(order.total_amount) * float(rule.driver_commission_percent)) / 100.0, 2)
    total = round(base + per_can + comm, 2)
    return base, per_can, comm, total, rule.id


def create_earning_for_delivered_order(
    db: Session,
    order: Order,
    assignment: Optional[DeliveryAssignment],
    driver_id: str,
) -> DriverEarning:
    existing = db.query(DriverEarning).filter(DriverEarning.order_id == order.id).first()
    if existing:
        return existing

    base, per_can, comm, total, rule_id = estimate_driver_earning(db, order)
    earning = DriverEarning(
        driver_id=driver_id,
        order_id=order.id,
        assignment_id=assignment.id if assignment else None,
        commission_rule_id=rule_id,
        base_amount=base,
        per_can_amount=per_can,
        commission_amount=comm,
        total_earning=total,
        status="PENDING",
    )
    db.add(earning)
    return earning
