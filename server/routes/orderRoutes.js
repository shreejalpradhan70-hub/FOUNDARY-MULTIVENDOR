import express from "express";

import {
  createOrder,
  getDeliveryQuote,
  getMyOrders,
  getOrderById,
  getVendorOrders,
  updateOrderStatus,
  getAllOrders,
  cancelOrder,
  markCodCollected,
} from "../controllers/orderController.js";

import {
  payOrder,
  verifyPayment,
} from "../controllers/paymentController.js";

import {
  protect,
  authorize,
} from "../middleware/authMiddleware.js";
import {
  orderCreationLimiter,
  paymentAttemptLimiter,
} from "../middleware/rateLimiters.js";

const router =
  express.Router();

// =====================================================
// Customer
// =====================================================

// Delivery quote MUST come before /:id
router.post(
  "/delivery-quote",
  protect,
  authorize("customer"),
  getDeliveryQuote
);

router.post(
  "/",
  protect,
  authorize("customer"),
  orderCreationLimiter,
  createOrder
);

router.get(
  "/my-orders",
  protect,
  authorize("customer"),
  getMyOrders
);

router.put(
  "/:id/cancel",
  protect,
  authorize("customer"),
  cancelOrder
);

// Online payment (aliases used by the client)
router.post(
  "/:id/pay",
  protect,
  authorize("customer"),
  paymentAttemptLimiter,
  payOrder
);

router.post(
  "/:id/verify-payment",
  protect,
  authorize("customer"),
  paymentAttemptLimiter,
  verifyPayment
);

// =====================================================
// Vendor
// =====================================================

router.get(
  "/vendor",
  protect,
  authorize("vendor"),
  getVendorOrders
);

router.put(
  "/:id/status",
  protect,
  authorize("vendor"),
  updateOrderStatus
);

// =====================================================
// Admin
// =====================================================

router.get(
  "/admin/all",
  protect,
  authorize("admin"),
  getAllOrders
);

router.put(
  "/:id/cod-collected",
  protect,
  authorize("admin"),
  markCodCollected
);

// =====================================================
// Single Order
// =====================================================

router.get(
  "/:id",
  protect,
  getOrderById
);

export default router;
