import Order from "../models/Order.js";
import Cart from "../models/Cart.js";
import Product from "../models/Product.js";
import Vendor from "../models/Vendor.js";
import Settings from "../models/Settings.js";
import Coupon from "../models/Coupon.js";
import CouponRedemption from "../models/CouponRedemption.js";
import User from "../models/User.js";
import { notifyEmail, orderSummaryHtml } from "../utils/notify.js";
import { httpError } from "../utils/httpError.js";
import {
  allocateCouponDiscount,
  computeCouponDiscount,
} from "../utils/couponPricing.js";
import { lookupAddress } from "./geocodingController.js";

/**
 * Decrement product + variant stock atomically.
 * items: [{ product, quantity, title?, variantKey? }]
 * Throws with statusCode 400 if any line lacks stock.
 * On partial failure, rolls back already-reserved lines.
 */
async function reserveStock(items) {
  const reserved = [];
  try {
    for (const { product, quantity, title, variantKey } of items) {
      const productId = product._id || product;
      const qty = Number(quantity) || 0;
      if (qty <= 0) continue;

      const key = String(variantKey || "").trim();
      let updated;

      if (key) {
        // Variant product: decrement both total stock and the matching variant
        updated = await Product.findOneAndUpdate(
          {
            _id: productId,
            stock: { $gte: qty },
            variants: {
              $elemMatch: { key, stock: { $gte: qty } },
            },
          },
          {
            $inc: {
              stock: -qty,
              "variants.$[v].stock": -qty,
            },
          },
          {
            arrayFilters: [{ "v.key": key }],
            new: true,
          }
        );
      } else {
        updated = await Product.findOneAndUpdate(
          { _id: productId, stock: { $gte: qty } },
          { $inc: { stock: -qty } },
          { new: true }
        );
      }

      if (!updated) {
        throw httpError(`Insufficient stock for "${title || product.title || "product"}"${
            key ? ` (${key})` : ""
          }`);
      }
      reserved.push({ productId, quantity: qty, variantKey: key });
    }
  } catch (err) {
    // Best-effort rollback of already-reserved lines
    for (const r of reserved.reverse()) {
      try {
        if (r.variantKey) {
          await Product.findOneAndUpdate(
            { _id: r.productId, "variants.key": r.variantKey },
            {
              $inc: {
                stock: r.quantity,
                "variants.$[v].stock": r.quantity,
              },
            },
            { arrayFilters: [{ "v.key": r.variantKey }] }
          );
        } else {
          await Product.findByIdAndUpdate(r.productId, {
            $inc: { stock: r.quantity },
          });
        }
      } catch (_) {
        /* ignore rollback errors */
      }
    }
    throw err;
  }
  return reserved;
}

async function restoreReservedStock(reservedLines) {
  const rollbackErrors = [];
  for (const line of [...reservedLines].reverse()) {
    try {
      if (line.variantKey) {
        await Product.findOneAndUpdate(
          { _id: line.productId, "variants.key": line.variantKey },
          {
            $inc: {
              stock: line.quantity,
              "variants.$[v].stock": line.quantity,
            },
          },
          { arrayFilters: [{ "v.key": line.variantKey }] }
        );
      } else {
        await Product.findByIdAndUpdate(line.productId, {
          $inc: { stock: line.quantity },
        });
      }
    } catch (error) {
      rollbackErrors.push(error);
    }
  }
  if (rollbackErrors.length) {
    console.error("Stock reservation rollback failed", rollbackErrors);
    throw new Error("Unable to roll back reserved inventory");
  }
}

/**
 * Restore product + variant stock for cancelled line items
 * that have not been restored yet. Sets item.stockRestored = true.
 */
async function restoreStockForItems(orderItems) {
  for (const item of orderItems) {
    if (item.stockRestored) continue;
    if (item.status !== "cancelled") continue;
    const qty = Number(item.quantity) || 0;
    if (qty <= 0 || !item.product) continue;

    const key = String(item.variantKey || "").trim();
    if (key) {
      await Product.findOneAndUpdate(
        { _id: item.product, "variants.key": key },
        {
          $inc: {
            stock: qty,
            "variants.$[v].stock": qty,
          },
        },
        { arrayFilters: [{ "v.key": key }] }
      );
    } else {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { stock: qty },
      });
    }
    item.stockRestored = true;
  }
}

async function reserveCouponUse(couponId, userId, perUserLimit) {
  const limit = Math.max(1, Number(perUserLimit) || 1);
  const updated = await CouponRedemption.findOneAndUpdate(
    { coupon: couponId, user: userId, uses: { $lt: limit } },
    { $inc: { uses: 1 } },
    { new: true }
  );
  if (updated) return true;

  try {
    await CouponRedemption.create({ coupon: couponId, user: userId, uses: 1 });
    return true;
  } catch (error) {
    if (error.code !== 11000) throw error;
    const retried = await CouponRedemption.findOneAndUpdate(
      { coupon: couponId, user: userId, uses: { $lt: limit } },
      { $inc: { uses: 1 } },
      { new: true }
    );
    return Boolean(retried);
  }
}

async function releaseCouponUse(couponId, userId) {
  const redemption = await CouponRedemption.findOneAndUpdate(
    { coupon: couponId, user: userId, uses: { $gt: 0 } },
    { $inc: { uses: -1 } },
    { new: true }
  );
  if (redemption?.uses === 0) {
    await CouponRedemption.deleteOne({ _id: redemption._id, uses: 0 });
  }
}

// =====================================================
// Delivery Configuration
// =====================================================
//
// Delivery is calculated per vendor.
//
// 0 - 3 km       = RS 50
// >3 - 7 km      = RS 150
// >7 - 12 km     = RS 250
// >12 km         = RS 350
// =====================================================

const DELIVERY_RATES = {
  upTo3Km: 50,
  upTo7Km: 150,
  upTo12Km: 250,
  above12Km: 350,
};

// =====================================================
// Order Status Transitions
// =====================================================
//
// pending -> processing -> shipped -> delivered
// cancelled allowed from pending or processing only
// =====================================================

const ALLOWED_STATUS_TRANSITIONS = {
  pending: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

// =====================================================
// Helpers
// =====================================================

const roundMoney = (value) => {
  return Math.round(Number(value) * 100) / 100;
};

const validateCoordinates = (latitude, longitude) => {
  const lat = Number(latitude);
  const lng = Number(longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }

  if (lat < -90 || lat > 90) {
    return false;
  }

  if (lng < -180 || lng > 180) {
    return false;
  }

  return true;
};

const calculateDistanceKm = (
  latitude1,
  longitude1,
  latitude2,
  longitude2
) => {
  const earthRadiusKm = 6371;

  const toRadians = (degrees) => {
    return (degrees * Math.PI) / 180;
  };

  const lat1 = toRadians(latitude1);
  const lat2 = toRadians(latitude2);

  const deltaLatitude = toRadians(latitude2 - latitude1);
  const deltaLongitude = toRadians(longitude2 - longitude1);

  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(deltaLongitude / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadiusKm * c;
};

const calculateDeliveryFee = (distanceKm) => {
  if (distanceKm <= 3) {
    return DELIVERY_RATES.upTo3Km;
  }

  if (distanceKm <= 7) {
    return DELIVERY_RATES.upTo7Km;
  }

  if (distanceKm <= 12) {
    return DELIVERY_RATES.upTo12Km;
  }

  return DELIVERY_RATES.above12Km;
};

const validateShippingAddress = (shippingAddress) => {
  if (
    !shippingAddress?.fullName ||
    !shippingAddress?.phone ||
    !shippingAddress?.address ||
    !shippingAddress?.city ||
    !shippingAddress?.country
  ) {
    return "Complete shipping address is required";
  }

  return null;
};

const resolveShippingCoordinates = async (shippingAddress) => {
  const query = [
    shippingAddress.address,
    shippingAddress.city,
    shippingAddress.postalCode,
    shippingAddress.country,
  ]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(", ");
  const results = await lookupAddress(query, 1);
  const result = Array.isArray(results) ? results[0] : null;
  if (!result || !validateCoordinates(result.lat, result.lon)) {
    throw httpError(
      "We could not verify this delivery address. Please add a more specific address.",
      400
    );
  }
  return {
    latitude: Number(result.lat),
    longitude: Number(result.lon),
  };
};

// Shared populate helper so path always matches Order schema
const populateOrder = (query) => {
  return query
    .populate("user", "name email")
    .populate("items.vendor", "storeName storeSlug logo location")
    .populate("items.product", "title price images")
    .populate({
      path: "delivery.vendors.vendor",
      select: "storeName storeSlug logo location",
      strictPopulate: false,
    });
};

export const vendorOrderView = (order, vendorId) => {
    const data = typeof order.toObject === "function" ? order.toObject() : { ...order };
    const vendorItems = data.items.filter(
      (item) => String(item.vendor?._id || item.vendor) === String(vendorId)
    );
    const vendorDelivery = (data.delivery?.vendors || []).filter(
      (entry) => String(entry.vendor?._id || entry.vendor) === String(vendorId)
    );
    const subtotal = roundMoney(
      vendorItems.reduce((sum, item) => sum + Number(item.subtotal || 0), 0)
    );
    const discountAmount = roundMoney(
      vendorItems.reduce((sum, item) => sum + Number(item.couponDiscount || 0), 0)
    );
    const deliveryFee = roundMoney(
      vendorDelivery.reduce((sum, entry) => sum + Number(entry.fee || 0), 0)
    );

    return {
      _id: data._id,
      orderNumber: data.orderNumber,
      createdAt: data.createdAt,
      user: data.user ? { _id: data.user._id, name: data.user.name } : null,
      items: vendorItems,
      subtotal,
      discountAmount,
      deliveryFee,
      totalAmount: roundMoney(subtotal - discountAmount + deliveryFee),
      platformCommission: roundMoney(
        vendorItems.reduce((sum, item) => sum + Number(item.platformCommission || 0), 0)
      ),
      vendorEarnings: roundMoney(
        vendorItems.reduce((sum, item) => sum + Number(item.vendorEarnings || 0), 0)
      ),
      delivery: { totalFee: deliveryFee, vendors: vendorDelivery },
      status: aggregateOrderStatus(vendorItems.map((item) => item.status)),
      paymentMethod: data.paymentMethod,
      paymentStatus: data.paymentStatus,
      shippingAddress: data.shippingAddress,
    };
};

function aggregateOrderStatus(statuses) {
    if (statuses.length && statuses.every((status) => status === "cancelled")) {
      return "cancelled";
    }
    if (
      statuses.length &&
      statuses.every((status) => status === "delivered" || status === "cancelled") &&
      statuses.includes("delivered")
    ) {
      return "delivered";
    }
    if (statuses.includes("shipped")) return "shipped";
    if (statuses.includes("processing")) return "processing";
    return "pending";
}

function recalculateUnpaidOrder(order) {
    const activeItems = order.items.filter((item) => item.status !== "cancelled");
    const activeVendorIds = new Set(activeItems.map((item) => String(item.vendor)));
    const deliveryVendors = (order.delivery?.vendors || []).filter((entry) =>
      activeVendorIds.has(String(entry.vendor))
    );
    const subtotal = roundMoney(
      activeItems.reduce((sum, item) => sum + Number(item.subtotal || 0), 0)
    );
    const discountAmount = roundMoney(
      activeItems.reduce((sum, item) => sum + Number(item.couponDiscount || 0), 0)
    );
    const deliveryFee = roundMoney(
      deliveryVendors.reduce((sum, entry) => sum + Number(entry.fee || 0), 0)
    );

    order.subtotal = subtotal;
    order.discountAmount = discountAmount;
    order.deliveryFee = deliveryFee;
    order.totalAmount = roundMoney(subtotal - discountAmount + deliveryFee);
    order.platformCommission = roundMoney(
      activeItems.reduce((sum, item) => sum + Number(item.platformCommission || 0), 0)
    );
    order.vendorEarnings = roundMoney(
      activeItems.reduce((sum, item) => sum + Number(item.vendorEarnings || 0), 0)
    );
    order.delivery = { totalFee: deliveryFee, vendors: deliveryVendors };
}

// =====================================================
// Get Cart + Validate Products + Vendors
// =====================================================

const getValidatedCart = async (userId) => {
  const cart = await Cart.findOne({ user: userId }).populate("items.product");

  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
    throw httpError("Cart is empty");
  }

  const vendorIds = [
    ...new Set(
      cart.items
        .map((item) => item.product?.vendor)
        .filter(Boolean)
        .map((id) => String(id))
    ),
  ];
  const approvedVendors = await Vendor.find({
    _id: { $in: vendorIds },
    status: "approved",
  });
  const vendorById = new Map(
    approvedVendors.map((vendor) => [String(vendor._id), vendor])
  );
  const validatedItems = [];

  for (const item of cart.items) {
    const product = item.product;

    if (!product || !product.isPublished) {
      throw httpError(`Product unavailable: ${product?.title || "Unknown"}`);
    }

    if (!product.vendor) {
      throw httpError(`Product has no valid vendor: ${product.title}`);
    }

    const vendor = vendorById.get(String(product.vendor));

    if (!vendor) {
      throw httpError(`Vendor is not currently approved for product: ${product.title}`);
    }

    if (
      !vendor.location ||
      !validateCoordinates(
        vendor.location.latitude,
        vendor.location.longitude
      )
    ) {
      throw httpError(`Vendor location is not configured: ${vendor.storeName}`);
    }

    const quantity = Number(item.quantity);

    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !Number.isInteger(quantity)
    ) {
      throw httpError(`Invalid quantity for product: ${product.title}`);
    }

    const variantKey = String(item.variantKey || "").trim();
    let variantLabel = String(item.variantLabel || "").trim();
    let availableStock = Number(product.stock);
    let basePrice = Number(product.price);

    if (product.hasVariants && Array.isArray(product.variants) && product.variants.length > 0) {
      if (!variantKey) {
        throw httpError(`Please select an option for "${product.title}"`);
      }
      const match = product.variants.find((v) => v.key === variantKey);
      if (!match) {
        throw httpError(`Selected option is unavailable for "${product.title}"`);
      }
      availableStock = Number(match.stock);
      basePrice = Number(match.price);
      variantLabel = match.label || variantKey;
    }

    if (availableStock < quantity) {
      throw httpError(`Insufficient stock for "${product.title}"${variantLabel ? ` (${variantLabel})` : ""} (available: ${availableStock})`);
    }

    if (!Number.isFinite(basePrice) || basePrice < 0) {
      throw httpError(`Invalid price for product: ${product.title}`);
    }

    let discount = Number(product.discountPercentage || 0);

    if (!Number.isFinite(discount)) {
      discount = 0;
    }

    discount = Math.min(Math.max(discount, 0), 100);

    const effectivePrice = roundMoney(
      basePrice - (basePrice * discount) / 100
    );

    const lineSubtotal = roundMoney(effectivePrice * quantity);

    validatedItems.push({
      item,
      product,
      vendor,
      quantity,
      effectivePrice,
      lineSubtotal,
      variantKey,
      variantLabel,
    });
  }

  return {
    cart,
    items: validatedItems,
  };
};

// =====================================================
// Calculate Order Pricing
// =====================================================

const calculateOrderPricing = ({
  items,
  customerLatitude,
  customerLongitude,
}) => {
  const vendorMap = new Map();
  let subtotal = 0;

  for (const item of items) {
    subtotal += item.lineSubtotal;

    const vendorId = item.vendor._id.toString();

    if (!vendorMap.has(vendorId)) {
      vendorMap.set(vendorId, item.vendor);
    }
  }

  subtotal = roundMoney(subtotal);

  const deliveryVendors = [];
  let totalDeliveryFee = 0;

  for (const vendor of vendorMap.values()) {
    const distanceKm = calculateDistanceKm(
      customerLatitude,
      customerLongitude,
      vendor.location.latitude,
      vendor.location.longitude
    );

    const roundedDistance = Math.round(distanceKm * 100) / 100;
    const fee = calculateDeliveryFee(roundedDistance);

    deliveryVendors.push({
      vendor: vendor._id,
      distanceKm: roundedDistance,
      fee,
    });

    totalDeliveryFee += fee;
  }

  totalDeliveryFee = roundMoney(totalDeliveryFee);

  const totalAmount = roundMoney(subtotal + totalDeliveryFee);

  return {
    subtotal,
    deliveryFee: totalDeliveryFee,
    totalAmount,
    delivery: {
      totalFee: totalDeliveryFee,
      vendors: deliveryVendors,
    },
  };
};

// =====================================================
// Customer: Delivery Quote
// =====================================================

export const getDeliveryQuote = async (req, res) => {
  try {
    const { shippingAddress } = req.body;
    const shippingError = validateShippingAddress(shippingAddress);
    if (shippingError) {
      return res.status(400).json({ message: shippingError });
    }
    const { latitude, longitude } = await resolveShippingCoordinates(shippingAddress);

    const { items } = await getValidatedCart(req.user._id);

    const pricing = calculateOrderPricing({
      items,
      customerLatitude: latitude,
      customerLongitude: longitude,
    });

    return res.json({
      subtotal: pricing.subtotal,
      deliveryFee: pricing.deliveryFee,
      totalAmount: pricing.totalAmount,
      delivery: pricing.delivery,
    });
  } catch (error) {
    console.error("Get delivery quote error:", error);

    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to calculate delivery quote",
    });
  }
};

// =====================================================
// Customer: Place Order
// =====================================================

export const createOrder = async (req, res) => {
  try {
    const {
      shippingAddress,
      paymentMethod = "cod",
      couponCode = "",
      idempotencyKey: rawIdempotencyKey,
    } = req.body;

    // Prefer body key; also accept Idempotency-Key header (common API pattern).
    const idempotencyKey = String(
      rawIdempotencyKey || req.headers["idempotency-key"] || ""
    )
      .trim()
      .slice(0, 64);

    // Same client key → same order (blocks double-click / retry duplicates).
    if (idempotencyKey) {
      const existing = await Order.findOne({
        user: req.user._id,
        idempotencyKey,
      });
      if (existing) {
        return res.status(200).json(existing);
      }
    }

    const allowedPaymentMethods = ["cod", "esewa", "khalti"];

    if (!allowedPaymentMethods.includes(paymentMethod)) {
      return res.status(400).json({
        message: "Invalid payment method. Use cod, esewa, or khalti.",
      });
    }

    const shippingError = validateShippingAddress(shippingAddress);

    if (shippingError) {
      return res.status(400).json({
        message: shippingError,
      });
    }

    const { latitude: customerLatitude, longitude: customerLongitude } =
      await resolveShippingCoordinates(shippingAddress);

    const { cart, items } = await getValidatedCart(req.user._id);

    // Admin platform cut — from Settings.commissionPercentage (default 10%)
    const settings = await Settings.getSingleton();
    const commissionPercentage = Number(settings.commissionPercentage) || 0;
    const rate = Math.min(100, Math.max(0, commissionPercentage)) / 100;

    let orderItems = items.map(
      ({ product, vendor, quantity, effectivePrice, lineSubtotal, variantKey, variantLabel }) => {
        return {
          product: product._id,
          vendor: vendor._id,
          title: product.title,
          price: effectivePrice,
          quantity,
          image: product.images?.[0] || "",
          variantKey: variantKey || "",
          variantLabel: variantLabel || "",
          subtotal: lineSubtotal,
          commissionRate: rate,
          couponDiscount: 0,
          platformCommission: 0,
          vendorEarnings: 0,
          status: "pending",
          cancellationReason: "",
        };
      }
    );

    const pricing = calculateOrderPricing({
      items,
      customerLatitude,
      customerLongitude,
    });

    // Optional promo code (platform-wide or matching vendor)
    let discountAmount = 0;
    let appliedCoupon = null;
    let userCouponReserved = false;
    const code = String(couponCode || "").trim().toUpperCase();
    if (code) {
      const coupon = await Coupon.findOne({ code });
      if (!coupon || !coupon.isCurrentlyValid()) {
        return res.status(400).json({ message: "Invalid or expired coupon code" });
      }
      const eligibleItems = coupon.vendor
        ? orderItems.filter(
            (item) => String(item.vendor) === String(coupon.vendor)
          )
        : orderItems;
      const eligibleSubtotal = roundMoney(
        eligibleItems.reduce((sum, item) => sum + item.subtotal, 0)
      );
      discountAmount = computeCouponDiscount(coupon, eligibleSubtotal);
      if (discountAmount <= 0) {
        return res.status(400).json({
          message: `Coupon requires minimum order of RS ${coupon.minOrderAmount || 0}`,
        });
      }
      appliedCoupon = coupon;
    }

    orderItems = allocateCouponDiscount(
      orderItems,
      discountAmount,
      appliedCoupon?.vendor || null
    );
    const platformCommission = roundMoney(
      orderItems.reduce((sum, item) => sum + item.platformCommission, 0)
    );
    const vendorEarnings = roundMoney(
      orderItems.reduce((sum, item) => sum + item.vendorEarnings, 0)
    );

    const totalAmount = Math.round(
      (pricing.subtotal - discountAmount + pricing.deliveryFee) * 100
    ) / 100;

    // Reserve inventory before creating the order
    const reservedLines = await reserveStock(
      items.map(({ product, quantity, variantKey }) => ({
        product,
        quantity,
        title: product.title,
        variantKey: variantKey || "",
      }))
    );

    // Reserve coupon limits after inventory is reserved; compensate on failure.
    if (appliedCoupon) {
      userCouponReserved = await reserveCouponUse(
        appliedCoupon._id,
        req.user._id,
        appliedCoupon.perUserLimit
      );
      if (!userCouponReserved) {
        await restoreReservedStock(reservedLines);
        return res.status(400).json({
          message: "You have reached this coupon's per-user usage limit",
        });
      }

      const now = new Date();
      const couponFilter = {
        _id: appliedCoupon._id,
        isActive: true,
        startsAt: { $lte: now },
        $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }],
      };
      if (appliedCoupon.usageLimit != null) {
        couponFilter.usedCount = { $lt: appliedCoupon.usageLimit };
      }
      const couponUpdated = await Coupon.findOneAndUpdate(
        couponFilter,
        { $inc: { usedCount: 1 } },
        { new: true }
      );
      if (!couponUpdated) {
        await restoreReservedStock(reservedLines);
        await releaseCouponUse(appliedCoupon._id, req.user._id);
        userCouponReserved = false;
        return res.status(400).json({
          message: "Coupon usage limit reached",
        });
      }
    }

    let order;
    try {
      const orderNumber = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const orderPayload = {
        user: req.user._id,
        orderNumber,
        items: orderItems,
        shippingAddress: {
          fullName: shippingAddress.fullName.trim(),
          phone: shippingAddress.phone.trim(),
          address: shippingAddress.address.trim(),
          city: shippingAddress.city.trim(),
          postalCode: String(shippingAddress.postalCode || "").trim(),
          country: shippingAddress.country.trim(),
          latitude: customerLatitude,
          longitude: customerLongitude,
        },
        subtotal: pricing.subtotal,
        deliveryFee: pricing.deliveryFee,
        discountAmount,
        totalAmount,
        delivery: pricing.delivery,
        commissionPercentage,
        platformCommission,
        vendorEarnings,
        couponCode: appliedCoupon ? appliedCoupon.code : "",
        coupon: appliedCoupon ? appliedCoupon._id : null,
        paymentMethod,
        paymentStatus: "pending",
        status: "pending",
        stockReserved: true,
      };
      if (idempotencyKey) {
        orderPayload.idempotencyKey = idempotencyKey;
      }

      try {
        order = await Order.create(orderPayload);
      } catch (dupErr) {
        // Concurrent double-submit hit the unique (user, idempotencyKey) index.
        if (dupErr?.code === 11000 && idempotencyKey) {
          const existing = await Order.findOne({
            user: req.user._id,
            idempotencyKey,
          });
          if (existing) {
            await restoreReservedStock(reservedLines);
            if (appliedCoupon) {
              await Coupon.findByIdAndUpdate(appliedCoupon._id, {
                $inc: { usedCount: -1 },
              });
              if (userCouponReserved) {
                await releaseCouponUse(appliedCoupon._id, req.user._id);
                userCouponReserved = false;
              }
            }
            return res.status(200).json(existing);
          }
        }
        throw dupErr;
      }

      cart.items = [];
      await cart.save();

      // Notify customer (non-blocking)
      notifyEmail({
        to: req.user.email,
        subject: `Order placed — ${order.orderNumber}`,
        html: orderSummaryHtml(order, "Thanks for your order!"),
      });

      // Notify each vendor for their items
      const vendorIds = [
        ...new Set(orderItems.map((i) => String(i.vendor))),
      ];
      for (const vid of vendorIds) {
        const v = await Vendor.findById(vid).populate("user", "email");
        if (v?.user?.email) {
          notifyEmail({
            to: v.user.email,
            subject: `New order ${order.orderNumber}`,
            html: orderSummaryHtml(
              vendorOrderView(order, vid),
              `New order for ${v.storeName}`
            ),
          });
        }
      }
    } catch (createErr) {
      if (order?._id) await Order.deleteOne({ _id: order._id });
      await restoreReservedStock(reservedLines);
      if (appliedCoupon) {
        await Coupon.findOneAndUpdate(
          { _id: appliedCoupon._id, usedCount: { $gt: 0 } },
          { $inc: { usedCount: -1 } }
        );
        if (userCouponReserved) {
          await releaseCouponUse(appliedCoupon._id, req.user._id);
        }
      }
      throw createErr;
    }

    const populated = await populateOrder(Order.findById(order._id));

    return res.status(201).json(populated);
  } catch (error) {
    console.error("Create order error:", error);

    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to create order",
    });
  }
};

// =====================================================
// Customer: Get My Orders
// =====================================================

export const getMyOrders = async (req, res) => {
  try {
    const { status = "all" } = req.query;

    const query = {
      user: req.user._id,
    };

    if (status === "active") {
      query.status = {
        $in: ["pending", "processing", "shipped"],
      };
    } else if (status === "completed") {
      query.status = "delivered";
    } else if (status === "cancelled") {
      query.status = "cancelled";
    }

    const orders = await populateOrder(
      Order.find(query).sort({ createdAt: -1 })
    );

    return res.json(orders);
  } catch (error) {
    console.error("Get my orders error:", error);

    return res.status(500).json({
      message: error.message || "Failed to get orders",
    });
  }
};

// =====================================================
// Get Single Order
// =====================================================

export const getOrderById = async (req, res) => {
  try {
    const storedOrder = await Order.findById(req.params.id);

    if (!storedOrder) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    const isOwner =
      storedOrder.user &&
      storedOrder.user.toString() === req.user._id.toString();

    const isAdmin = req.user.role === "admin";

    let vendor;

    if (req.user.role === "vendor" && !isOwner && !isAdmin) {
      vendor = await Vendor.findOne({
        user: req.user._id,
        status: "approved",
      });
    }

    const vendorOwnsOrder = vendor && storedOrder.items.some(
      (item) => String(item.vendor) === String(vendor._id)
    );

    if (!isOwner && !isAdmin && !vendorOwnsOrder) {
      return res.status(403).json({
        message: "Access denied",
      });
    }

    const order = await populateOrder(Order.findById(req.params.id));
    return res.json(
      vendorOwnsOrder && !isOwner && !isAdmin
        ? vendorOrderView(order, vendor._id)
        : order
    );
  } catch (error) {
    console.error("Get order error:", error);

    return res.status(500).json({
      message: error.message || "Failed to get order",
    });
  }
};

// =====================================================
// Vendor: Get Orders
// =====================================================

export const getVendorOrders = async (req, res) => {
  try {
    const vendor = await Vendor.findOne({
      user: req.user._id,
      status: "approved",
    });

    if (!vendor) {
      return res.status(403).json({
        message: "Vendor not approved",
      });
    }

    const orders = await Order.find({
      "items.vendor": vendor._id,
    })
      .populate("user", "name")
      .populate("items.product", "title images price")
      .sort({ createdAt: -1 });

    const filtered = orders.map((order) => {
      const items = order.items.filter(
        (item) =>
          item.vendor && item.vendor.toString() === vendor._id.toString()
      );

      const subtotal = items.reduce(
        (sum, item) =>
          sum +
          Number(
            item.subtotal || Number(item.price) * Number(item.quantity)
          ),
        0
      );

      const deliveryInfo = order.delivery?.vendors?.find(
        (deliveryVendor) =>
          deliveryVendor.vendor?.toString() === vendor._id.toString()
      );

      return {
        _id: order._id,
        orderNumber: order.orderNumber,
        user: order.user,
        items,
        subtotal: roundMoney(subtotal),
        deliveryFee: deliveryInfo?.fee || 0,
        deliveryDistanceKm: deliveryInfo?.distanceKm || 0,
        status: aggregateOrderStatus(items.map((item) => item.status)),
        cancellationReason: order.cancellationReason || "",
        shippingAddress: order.shippingAddress,
        createdAt: order.createdAt,
      };
    });

    return res.json(filtered);
  } catch (error) {
    console.error("Get vendor orders error:", error);

    return res.status(500).json({
      message: error.message || "Failed to get vendor orders",
    });
  }
};

// =====================================================
// Vendor: Update Order Status
// =====================================================

export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      status,
      cancellationReason = "",
      trackingNumber = "",
    } = req.body;

    const allowedStatuses = [
      "processing",
      "shipped",
      "delivered",
      "cancelled",
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid order status",
      });
    }

    if (status === "cancelled" && !String(cancellationReason).trim()) {
      return res.status(400).json({
        message: "Cancellation reason is required",
      });
    }

    const vendor = await Vendor.findOne({
      user: req.user._id,
      status: "approved",
    });

    if (!vendor) {
      return res.status(403).json({
        message: "Approved vendor account required",
      });
    }

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    const vendorItems = order.items.filter(
      (item) =>
        item.vendor && item.vendor.toString() === vendor._id.toString()
    );

    if (vendorItems.length === 0) {
      return res.status(403).json({
        message: "You are not a vendor for this order",
      });
    }

    for (const item of vendorItems) {
      const allowedNextStatuses =
        ALLOWED_STATUS_TRANSITIONS[item.status] || [];

      if (!allowedNextStatuses.includes(status)) {
        return res.status(400).json({
          message: `Cannot change "${item.title}" from "${item.status}" to "${status}"`,
        });
      }
    }

    for (const item of vendorItems) {
      item.status = status;

      if (status === "cancelled") {
        item.cancellationReason = String(cancellationReason).trim();
      } else {
        item.cancellationReason = "";
      }

      if (status === "shipped" && String(trackingNumber).trim()) {
        item.trackingNumber = String(trackingNumber).trim();
      }
      if (status === "delivered") {
        item.deliveredAt = new Date();
      }
    }

    // Restore stock for newly cancelled vendor lines
    if (status === "cancelled") {
      await restoreStockForItems(vendorItems);
    }

    const itemStatuses = order.items.map((item) => item.status);

    if (
      itemStatuses.length > 0 &&
      itemStatuses.every((itemStatus) => itemStatus === "cancelled")
    ) {
      order.status = "cancelled";
    } else if (
      itemStatuses.length > 0 &&
      itemStatuses.every(
        (itemStatus) =>
          itemStatus === "delivered" || itemStatus === "cancelled"
      ) &&
      itemStatuses.some((itemStatus) => itemStatus === "delivered")
    ) {
      order.status = "delivered";
    } else if (itemStatuses.some((itemStatus) => itemStatus === "shipped")) {
      order.status = "shipped";
    } else if (
      itemStatuses.some((itemStatus) => itemStatus === "processing")
    ) {
      order.status = "processing";
    } else {
      order.status = "pending";
    }

    if (order.status === "cancelled") {
      const reasons = order.items
        .filter(
          (item) =>
            item.status === "cancelled" && item.cancellationReason
        )
        .map((item) => item.cancellationReason);

      order.cancellationReason = reasons.join("; ");
    } else {
      order.cancellationReason = "";
    }
    if (status === "cancelled" && order.paymentStatus === "paid") {
      order.paymentStatus = "refund_pending";
    } else if (status === "cancelled") {
      recalculateUnpaidOrder(order);
    }

    await order.save();

    const updatedOrder = await populateOrder(Order.findById(order._id));

    // Email customer on status change
    try {
      const customer = await User.findById(order.user).select("email");
      if (customer?.email) {
        notifyEmail({
          to: customer.email,
          subject: `Order ${order.orderNumber} — ${status}`,
          html: orderSummaryHtml(
            order,
            `Your order is now: ${status}${
              trackingNumber
                ? ` (tracking: ${String(trackingNumber).trim()})`
                : ""
            }`
          ),
        });
      }
    } catch {
      /* ignore */
    }

    return res.json(updatedOrder);
  } catch (error) {
    console.error("Update order status error:", error);

    return res.status(500).json({
      message: error.message || "Failed to update order status",
    });
  }
};

// =====================================================
// Customer: Cancel Pending Order
// =====================================================

export const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = "Cancelled by customer" } = req.body;

    const order = await Order.findById(id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Access denied" });
    }

    if (order.status !== "pending") {
      return res.status(400).json({
        message: `Order cannot be cancelled because it is already "${order.status}"`,
      });
    }

    // Cancel main order and all line items
    order.status = "cancelled";
    order.cancellationReason = String(reason).trim();
    for (const item of order.items) {
      item.status = "cancelled";
      item.cancellationReason = String(reason).trim();
    }
    if (order.paymentStatus === "paid") {
      order.paymentStatus = "refund_pending";
    } else {
      recalculateUnpaidOrder(order);
    }

    // Restore inventory
    await restoreStockForItems(order.items);

    await order.save();

    const updatedOrder = await populateOrder(Order.findById(order._id));

    // Notify customer
    notifyEmail({
      to: req.user.email,
      subject: `Order ${order.orderNumber} cancelled`,
      html: orderSummaryHtml(order, "Your order has been cancelled."),
    });

    return res.json(updatedOrder);
  } catch (error) {
    console.error("Cancel order error:", error);
    return res.status(500).json({
      message: error.message || "Failed to cancel order",
    });
  }
};

export const markCodCollected = async (req, res) => {
  try {
    const reference = String(req.body.reference || "").trim();
    if (!reference) {
      return res.status(400).json({
        message: "Collection receipt or reconciliation reference is required",
      });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.paymentMethod !== "cod" || order.paymentStatus !== "pending") {
      return res.status(400).json({ message: "Order is not awaiting COD collection" });
    }

    const fulfilledItems = order.items.filter((item) => item.status !== "cancelled");
    if (
      fulfilledItems.length === 0 ||
      fulfilledItems.some((item) => item.status !== "delivered")
    ) {
      return res.status(400).json({
        message: "COD can only be collected after every active item is delivered",
      });
    }

    order.paymentStatus = "paid";
    order.paymentTransactionId = reference;
    order.paymentProviderData = {
      ...(order.paymentProviderData || {}),
      collectionReference: reference,
      collectedBy: String(req.user._id),
      collectedAt: new Date().toISOString(),
    };
    await order.save();
    return res.json(order);
  } catch (error) {
    console.error("Mark COD collection error:", error);
    return res.status(500).json({
      message: error.message || "Failed to record COD collection",
    });
  }
};

// =====================================================
// Admin: Get All Orders
// =====================================================

export const getAllOrders = async (req, res) => {
  try {
    const orders = await populateOrder(
      Order.find().sort({ createdAt: -1 })
    );

    return res.json(orders);
  } catch (error) {
    console.error("Get all orders error:", error);

    return res.status(500).json({
      message: error.message || "Failed to get all orders",
    });
  }
};
