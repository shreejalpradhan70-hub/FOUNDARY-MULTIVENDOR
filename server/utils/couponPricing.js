export function computeCouponDiscount(coupon, subtotal) {
  if (!coupon) return 0;
  const eligibleSubtotal = Math.max(0, Number(subtotal) || 0);
  if (eligibleSubtotal < (Number(coupon.minOrderAmount) || 0)) return 0;

  let discount = 0;
  if (coupon.discountType === "fixed") {
    discount = Number(coupon.discountValue) || 0;
  } else {
    discount = (eligibleSubtotal * (Number(coupon.discountValue) || 0)) / 100;
    if (coupon.maxDiscount != null) {
      discount = Math.min(discount, Number(coupon.maxDiscount));
    }
  }
  return Math.round(Math.min(discount, eligibleSubtotal) * 100) / 100;
}

export function allocateCouponDiscount(items, discountAmount, eligibleVendorId = null) {
  const eligible = items.filter(
    (item) =>
      !eligibleVendorId ||
      String(item.vendor?._id || item.vendor) === String(eligibleVendorId)
  );
  const totalCents = eligible.reduce(
    (sum, item) => sum + Math.round(Number(item.subtotal || 0) * 100),
    0
  );
  if (totalCents === 0) {
    return items.map(({ commissionRate, ...item }) => ({
      ...item,
      couponDiscount: 0,
      platformCommission: 0,
      vendorEarnings: 0,
    }));
  }
  const discountCents = Math.min(
    totalCents,
    Math.round((Number(discountAmount) || 0) * 100)
  );
  let remainingCents = discountCents;
  const allocated = new Map();

  eligible.forEach((item, index) => {
    const lineCents = Math.round(Number(item.subtotal || 0) * 100);
    const share =
      index === eligible.length - 1
        ? remainingCents
        : Math.min(lineCents, Math.floor((discountCents * lineCents) / totalCents));
    allocated.set(item, share);
    remainingCents -= share;
  });

  return items.map((item) => {
    const couponDiscount = (allocated.get(item) || 0) / 100;
    const netSubtotal = Math.round((Number(item.subtotal || 0) - couponDiscount) * 100) / 100;
    const { commissionRate, ...line } = item;
    return {
      ...line,
      couponDiscount,
      platformCommission:
        Math.round(netSubtotal * (Number(item.commissionRate) || 0) * 100) / 100,
      vendorEarnings: Math.round(
        (netSubtotal -
          Math.round(netSubtotal * (Number(item.commissionRate) || 0) * 100) / 100) *
          100
      ) / 100,
    };
  });
}
