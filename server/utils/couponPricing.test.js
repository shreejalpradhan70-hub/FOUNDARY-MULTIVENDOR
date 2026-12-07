import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateCouponDiscount,
  computeCouponDiscount,
} from "./couponPricing.js";

test("coupon discounts are allocated exactly in cents and commission uses net lines", () => {
  const items = [
    { vendor: "vendor-a", subtotal: 10, commissionRate: 0.1 },
    { vendor: "vendor-b", subtotal: 20, commissionRate: 0.1 },
  ];

  const allocated = allocateCouponDiscount(items, 1);

  assert.deepEqual(
    allocated.map((item) => item.couponDiscount),
    [0.33, 0.67]
  );
  assert.deepEqual(
    allocated.map((item) => item.vendorEarnings),
    [8.7, 17.4]
  );
  assert.equal(
    allocated.reduce((sum, item) => sum + item.couponDiscount, 0),
    1
  );
});

test("vendor coupons discount only qualifying vendor lines", () => {
  const items = [
    { vendor: "vendor-a", subtotal: 10, commissionRate: 0.1 },
    { vendor: "vendor-b", subtotal: 20, commissionRate: 0.1 },
  ];

  const allocated = allocateCouponDiscount(items, 5, "vendor-b");

  assert.deepEqual(
    allocated.map((item) => item.couponDiscount),
    [0, 5]
  );
  assert.equal(allocated[0].vendorEarnings, 9);
  assert.equal(allocated[1].vendorEarnings, 13.5);
});

test("fixed and percentage coupon calculations are capped by eligible subtotal", () => {
  assert.equal(
    computeCouponDiscount(
      { discountType: "fixed", discountValue: 20, minOrderAmount: 0 },
      12.34
    ),
    12.34
  );
  assert.equal(
    computeCouponDiscount(
      {
        discountType: "percent",
        discountValue: 50,
        maxDiscount: 4,
        minOrderAmount: 10,
      },
      20
    ),
    4
  );
});
