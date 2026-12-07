import ReturnRequest from "../models/ReturnRequest.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import { notifyEmail } from "../utils/notify.js";

export const createReturnRequest = async (req, res) => {
  try {
    const { orderId, orderItemId, reason, details } = req.body;

    if (
      !orderId ||
      !orderItemId ||
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.length > 200 ||
      (details != null &&
        (typeof details !== "string" || details.length > 2000))
    ) {
      return res.status(400).json({
        message: "Provide a return reason of up to 200 characters and valid details",
      });
    }

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (String(order.user) !== String(req.user._id)) {
      return res.status(403).json({ message: "Not your order" });
    }

    const item = order.items.id(orderItemId);
    if (!item) {
      return res.status(404).json({ message: "Order item not found" });
    }

    if (item.status !== "delivered") {
      return res.status(400).json({
        message: "Returns are only allowed for delivered items",
      });
    }
    if (
      !item.deliveredAt ||
      item.deliveredAt.getTime() < Date.now() - 7 * 24 * 60 * 60 * 1000
    ) {
      return res.status(400).json({
        message: "Returns must be requested within 7 days of delivery",
      });
    }

    const existing = await ReturnRequest.findOne({
      order: orderId,
      orderItemId,
    });
    if (existing && ["pending", "approved", "refunded"].includes(existing.status)) {
      return res.status(400).json({ message: "Return already requested for this item" });
    }

    const request = existing || new ReturnRequest({
      order: order._id,
      user: req.user._id,
      vendor: item.vendor,
      orderItemId: item._id,
      product: item.product,
    });
    request.reason = reason.trim();
    request.details = String(details || "");
    request.refundAmount = Math.max(
      0,
      Math.round((Number(item.subtotal || 0) - Number(item.couponDiscount || 0)) * 100) /
        100
    );
    request.status = "pending";
    request.adminNote = "";
    request.refundReference = "";
    await request.save();

    res.status(201).json(request);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Return already requested for this item",
      });
    }
    res.status(500).json({ message: error.message });
  }
};

export const getMyReturns = async (req, res) => {
  try {
    const list = await ReturnRequest.find({ user: req.user._id })
      .populate("order", "orderNumber totalAmount")
      .populate("product", "title images")
      .sort({ createdAt: -1 });
    res.json(list);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getVendorReturns = async (req, res) => {
  try {
    const Vendor = (await import("../models/Vendor.js")).default;
    const vendor = await Vendor.findOne({
      user: req.user._id,
      status: "approved",
    });
    if (!vendor) {
      return res.status(403).json({ message: "Vendor not approved" });
    }
    const list = await ReturnRequest.find({ vendor: vendor._id })
      .populate("order", "orderNumber")
      .populate("user", "name email")
      .populate("product", "title images")
      .sort({ createdAt: -1 });
    res.json(list);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllReturns = async (req, res) => {
  try {
    const list = await ReturnRequest.find()
      .populate("order", "orderNumber totalAmount")
      .populate("user", "name email")
      .populate("vendor", "storeName")
      .populate("product", "title")
      .sort({ createdAt: -1 });
    res.json(list);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateReturnStatus = async (req, res) => {
  try {
    const { status, adminNote, refundReference } = req.body;
    const allowed = ["approved", "rejected", "refunded", "cancelled"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const request = await ReturnRequest.findById(req.params.id)
      .populate("user", "email")
      .populate("order", "orderNumber");
    if (!request) {
      return res.status(404).json({ message: "Return request not found" });
    }

    // Once terminal, block further transitions
    const terminal = ["rejected", "refunded", "cancelled"];
    if (terminal.includes(request.status) && request.status !== status) {
      return res.status(400).json({
        message: `Return is already "${request.status}" and cannot be changed to "${status}"`,
      });
    }
    if (status === "refunded" && !String(refundReference || "").trim()) {
      return res.status(400).json({
        message: "A completed refund reference is required",
      });
    }

    request.status = status;
    if (adminNote != null) request.adminNote = adminNote;

    if (
      status === "refunded" &&
      request.product &&
      !request.stockRestored
    ) {
      const order = await Order.findById(request.order?._id || request.order);
      const item = order?.items?.id(request.orderItemId);
      const qty = item?.quantity || 1;
      const key = String(item?.variantKey || "").trim();

      if (key) {
        await Product.findOneAndUpdate(
          { _id: request.product, "variants.key": key },
          {
            $inc: {
              stock: qty,
              "variants.$[v].stock": qty,
            },
          },
          { arrayFilters: [{ "v.key": key }] }
        );
      } else {
        await Product.findByIdAndUpdate(request.product, {
          $inc: { stock: qty },
        });
      }
      request.stockRestored = true;
    }

    if (status === "refunded" && !request.refundedAt) {
      request.refundedAt = new Date();
      request.refundReference = String(refundReference).trim();
      const order = await Order.findById(request.order?._id || request.order);
      if (order?.paymentStatus === "paid") {
        order.paymentStatus = "refund_pending";
        await order.save();
      }
    }

    await request.save();

    if (request.user?.email) {
      notifyEmail({
        to: request.user.email,
        subject: `Return ${status} — order ${request.order?.orderNumber || ""}`,
        html: `<p>Your return request is now <strong>${status}</strong>.</p>
               <p>${request.adminNote || ""}</p>`,
      });
    }

    res.json(request);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
