import assert from "node:assert/strict";
import test from "node:test";
import { vendorOrderView } from "./orderController.js";

test("vendor order details include only that vendor's lines and fulfillment data", () => {
  const view = vendorOrderView(
    {
      _id: "order-1",
      orderNumber: "ORD-1",
      user: { _id: "customer-1", name: "Customer", email: "private@example.com" },
      items: [
        {
          vendor: { _id: "vendor-a", storeName: "A" },
          title: "Vendor A item",
          subtotal: 100,
          couponDiscount: 10,
          platformCommission: 9,
          vendorEarnings: 81,
          status: "processing",
        },
        {
          vendor: { _id: "vendor-b", storeName: "B" },
          title: "Vendor B item",
          subtotal: 200,
          platformCommission: 20,
          vendorEarnings: 180,
          status: "pending",
        },
      ],
      subtotal: 300,
      discountAmount: 10,
      totalAmount: 340,
      paymentProviderData: { private: "provider-reference" },
      delivery: {
        totalFee: 40,
        vendors: [
          { vendor: { _id: "vendor-a" }, fee: 10 },
          { vendor: { _id: "vendor-b" }, fee: 30 },
        ],
      },
    },
    "vendor-a"
  );

  assert.deepEqual(view.items.map((item) => item.title), ["Vendor A item"]);
  assert.equal(view.totalAmount, 100);
  assert.equal(view.delivery.totalFee, 10);
  assert.deepEqual(view.user, { _id: "customer-1", name: "Customer" });
  assert.equal("paymentProviderData" in view, false);
});
