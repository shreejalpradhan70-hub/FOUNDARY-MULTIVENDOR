import assert from "node:assert/strict";
import test from "node:test";
import Order from "../models/Order.js";
import Payout from "../models/Payout.js";
import ReturnRequest from "../models/ReturnRequest.js";
import { computeVendorBalance } from "./payoutController.js";

test("payout balance includes only paid, delivered, matured lines without open returns", async () => {
  const originals = {
    orderFind: Order.find,
    returnFind: ReturnRequest.find,
    payoutAggregate: Payout.aggregate,
  };
  const oldDelivery = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  const recentDelivery = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  Order.find = async () => [
    {
      items: [
        {
          _id: "eligible",
          vendor: "vendor-1",
          status: "delivered",
          deliveredAt: oldDelivery,
          vendorEarnings: 100,
          platformCommission: 10,
        },
        {
          _id: "return-open",
          vendor: "vendor-1",
          status: "delivered",
          deliveredAt: oldDelivery,
          vendorEarnings: 25,
          platformCommission: 2.5,
        },
        {
          _id: "recent",
          vendor: "vendor-1",
          status: "delivered",
          deliveredAt: recentDelivery,
          vendorEarnings: 40,
          platformCommission: 4,
        },
        {
          _id: "processing",
          vendor: "vendor-1",
          status: "processing",
          vendorEarnings: 50,
          platformCommission: 5,
        },
      ],
    },
  ];
  ReturnRequest.find = () => ({
    select: async () => [{ orderItemId: "return-open" }],
  });
  Payout.aggregate = async () => [{ total: 10 }];

  try {
    const balance = await computeVendorBalance("vendor-1");
    assert.equal(balance.grossEarnings, 100);
    assert.equal(balance.commission, 10);
    assert.equal(balance.alreadyAllocated, 10);
    assert.equal(balance.available, 90);
  } finally {
    Order.find = originals.orderFind;
    ReturnRequest.find = originals.returnFind;
    Payout.aggregate = originals.payoutAggregate;
  }
});
