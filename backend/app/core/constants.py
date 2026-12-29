from enum import Enum
from typing import Dict, List, Set


class RoleCode(str, Enum):
    SUPER_ADMIN = "SUPER_ADMIN"
    OPERATIONS_ADMIN = "OPERATIONS_ADMIN"
    VERIFICATION_ADMIN = "VERIFICATION_ADMIN"
    FINANCE_ADMIN = "FINANCE_ADMIN"
    SUPPORT_ADMIN = "SUPPORT_ADMIN"
    SHOP_OWNER = "SHOP_OWNER"
    SHOP_MANAGER = "SHOP_MANAGER"
    SHOP_DISPATCHER = "SHOP_DISPATCHER"
    DELIVERY_PARTNER = "DELIVERY_PARTNER"


ADMIN_ROLES: Set[str] = {
    RoleCode.SUPER_ADMIN.value,
    RoleCode.OPERATIONS_ADMIN.value,
    RoleCode.VERIFICATION_ADMIN.value,
    RoleCode.FINANCE_ADMIN.value,
    RoleCode.SUPPORT_ADMIN.value,
}

SHOP_ROLES: Set[str] = {
    RoleCode.SHOP_OWNER.value,
    RoleCode.SHOP_MANAGER.value,
    RoleCode.SHOP_DISPATCHER.value,
}


class AccountStatus(str, Enum):
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    ACTIVE = "ACTIVE"
    REJECTED = "REJECTED"
    SUSPENDED = "SUSPENDED"


class ApprovalStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    SUSPENDED = "SUSPENDED"


class ConnectionStatus(str, Enum):
    PENDING_SHOP = "PENDING_SHOP"       # Driver requested shop
    PENDING_DRIVER = "PENDING_DRIVER"   # Shop invited driver
    PENDING_ADMIN = "PENDING_ADMIN"     # Waiting on admin approval
    CONNECTED = "CONNECTED"
    REJECTED = "REJECTED"
    BLOCKED = "BLOCKED"
    DISCONNECTED = "DISCONNECTED"


class DriverAvailability(str, Enum):
    OFFLINE = "OFFLINE"
    ONLINE = "ONLINE"
    AVAILABLE = "AVAILABLE"
    BUSY = "BUSY"
    ON_BREAK = "ON_BREAK"
    ON_LEAVE = "ON_LEAVE"


class OrderStatus(str, Enum):
    DRAFT = "DRAFT"
    CONFIRMED = "CONFIRMED"
    AWAITING_DRIVER = "AWAITING_DRIVER"
    ASSIGNED = "ASSIGNED"
    ACCEPTED = "ACCEPTED"
    REACHED_SHOP = "REACHED_SHOP"
    PICKED_UP = "PICKED_UP"
    OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY"
    REACHED_CUSTOMER = "REACHED_CUSTOMER"
    DELIVERED = "DELIVERED"
    DELIVERY_FAILED = "DELIVERY_FAILED"
    CANCELLED = "CANCELLED"
    RETURN_REQUIRED = "RETURN_REQUIRED"


class DeliveryStatus(str, Enum):
    OFFERED = "OFFERED"
    ASSIGNED = "ASSIGNED"
    ACCEPTED = "ACCEPTED"
    REACHED_SHOP = "REACHED_SHOP"
    PICKED_UP = "PICKED_UP"
    OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY"
    REACHED_CUSTOMER = "REACHED_CUSTOMER"
    DELIVERED = "DELIVERED"
    DELIVERY_FAILED = "DELIVERY_FAILED"
    CANCELLED = "CANCELLED"
    RETURN_REQUIRED = "RETURN_REQUIRED"


# Strict validated state machine for delivery status transitions
VALID_DELIVERY_TRANSITIONS: Dict[str, Set[str]] = {
    DeliveryStatus.OFFERED.value: {
        DeliveryStatus.ACCEPTED.value,
        DeliveryStatus.ASSIGNED.value,
        DeliveryStatus.CANCELLED.value,
    },
    DeliveryStatus.ASSIGNED.value: {
        DeliveryStatus.ACCEPTED.value,
        DeliveryStatus.CANCELLED.value,
    },
    DeliveryStatus.ACCEPTED.value: {
        DeliveryStatus.REACHED_SHOP.value,
        DeliveryStatus.CANCELLED.value,
    },
    DeliveryStatus.REACHED_SHOP.value: {
        DeliveryStatus.PICKED_UP.value,
        DeliveryStatus.CANCELLED.value,
        DeliveryStatus.DELIVERY_FAILED.value,
    },
    DeliveryStatus.PICKED_UP.value: {
        DeliveryStatus.OUT_FOR_DELIVERY.value,
        DeliveryStatus.RETURN_REQUIRED.value,
        DeliveryStatus.DELIVERY_FAILED.value,
    },
    DeliveryStatus.OUT_FOR_DELIVERY.value: {
        DeliveryStatus.REACHED_CUSTOMER.value,
        DeliveryStatus.DELIVERY_FAILED.value,
        DeliveryStatus.RETURN_REQUIRED.value,
    },
    DeliveryStatus.REACHED_CUSTOMER.value: {
        DeliveryStatus.DELIVERED.value,
        DeliveryStatus.DELIVERY_FAILED.value,
        DeliveryStatus.RETURN_REQUIRED.value,
    },
    DeliveryStatus.DELIVERY_FAILED.value: {
        DeliveryStatus.RETURN_REQUIRED.value,
        DeliveryStatus.CANCELLED.value,
    },
    DeliveryStatus.RETURN_REQUIRED.value: {
        DeliveryStatus.CANCELLED.value,
    },
    DeliveryStatus.DELIVERED.value: set(),
    DeliveryStatus.CANCELLED.value: set(),
}


class PaymentMethod(str, Enum):
    ONLINE_RAZORPAY = "ONLINE_RAZORPAY"
    CASH_ON_DELIVERY = "CASH_ON_DELIVERY"
    UPI_COLLECT = "UPI_COLLECT"


class PaymentStatus(str, Enum):
    PENDING = "PENDING"
    INITIATED = "INITIATED"
    PAID = "PAID"
    FAILED = "FAILED"
    REFUND_PENDING = "REFUND_PENDING"
    REFUNDED = "REFUNDED"
    PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED"


class StockTxnType(str, Enum):
    STOCK_IN = "STOCK_IN"
    STOCK_OUT = "STOCK_OUT"
    ADJUSTMENT = "ADJUSTMENT"
    ORDER_RESERVED = "ORDER_RESERVED"
    ORDER_DISPATCHED = "ORDER_DISPATCHED"
    ORDER_RELEASED = "ORDER_RELEASED"
    EMPTY_RETURNED = "EMPTY_RETURNED"
    DAMAGED = "DAMAGED"


class PayoutStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    PROCESSING = "PROCESSING"
    PAID = "PAID"
    REJECTED = "REJECTED"


# Granular platform permissions
PERMISSIONS: List[dict] = [
    {"code": "platform.manage", "module": "platform", "description": "Full platform control"},
    {"code": "shops.read", "module": "shops", "description": "View shops"},
    {"code": "shops.verify", "module": "shops", "description": "Approve/reject/suspend shops"},
    {"code": "shops.manage_own", "module": "shops", "description": "Manage own shop profile and staff"},
    {"code": "drivers.read", "module": "drivers", "description": "View drivers"},
    {"code": "drivers.verify", "module": "drivers", "description": "Approve/reject/suspend drivers"},
    {"code": "drivers.self", "module": "drivers", "description": "Manage own driver profile and jobs"},
    {"code": "connections.manage", "module": "connections", "description": "Manage shop-driver connections"},
    {"code": "products.manage", "module": "products", "description": "Manage shop products and inventory"},
    {"code": "orders.read", "module": "orders", "description": "View orders"},
    {"code": "orders.create", "module": "orders", "description": "Create and confirm orders"},
    {"code": "orders.assign", "module": "orders", "description": "Assign or reassign drivers"},
    {"code": "orders.cancel", "module": "orders", "description": "Cancel eligible orders"},
    {"code": "operations.live", "module": "operations", "description": "Monitor live GPS and operations"},
    {"code": "finance.read", "module": "finance", "description": "View financial records"},
    {"code": "finance.manage", "module": "finance", "description": "Manage commissions, payouts, refunds"},
    {"code": "config.manage", "module": "config", "description": "Manage dynamic platform configuration"},
    {"code": "admin_users.manage", "module": "admin_users", "description": "Manage admin accounts and roles"},
    {"code": "reports.export", "module": "reports", "description": "Export CSV and PDF reports"},
    {"code": "audit.read", "module": "audit", "description": "Read platform audit logs"},
    {"code": "support.manage", "module": "support", "description": "Handle complaints and support tickets"},
]

ROLE_DEFAULT_PERMISSIONS: Dict[str, List[str]] = {
    RoleCode.SUPER_ADMIN.value: [p["code"] for p in PERMISSIONS],
    RoleCode.OPERATIONS_ADMIN.value: [
        "shops.read", "drivers.read", "connections.manage", "orders.read",
        "orders.assign", "orders.cancel", "operations.live", "reports.export",
        "audit.read", "support.manage",
    ],
    RoleCode.VERIFICATION_ADMIN.value: [
        "shops.read", "shops.verify", "drivers.read", "drivers.verify",
        "connections.manage", "audit.read",
    ],
    RoleCode.FINANCE_ADMIN.value: [
        "shops.read", "drivers.read", "orders.read", "finance.read",
        "finance.manage", "reports.export", "audit.read",
    ],
    RoleCode.SUPPORT_ADMIN.value: [
        "shops.read", "drivers.read", "orders.read", "support.manage", "audit.read",
    ],
    RoleCode.SHOP_OWNER.value: [
        "shops.manage_own", "products.manage", "connections.manage",
        "orders.read", "orders.create", "orders.assign", "orders.cancel",
        "operations.live", "finance.read", "reports.export",
    ],
    RoleCode.SHOP_MANAGER.value: [
        "products.manage", "connections.manage", "orders.read",
        "orders.create", "orders.assign", "orders.cancel", "operations.live", "finance.read",
    ],
    RoleCode.SHOP_DISPATCHER.value: [
        "orders.read", "orders.create", "orders.assign", "operations.live",
    ],
    RoleCode.DELIVERY_PARTNER.value: [
        "drivers.self", "orders.read",
    ],
}
