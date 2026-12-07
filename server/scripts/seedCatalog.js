import "dotenv/config";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import Category from "../models/Category.js";
import Product from "../models/Product.js";
import User from "../models/User.js";
import Vendor from "../models/Vendor.js";

const adminEmail = "catalog-seed-admin@example.invalid";
const vendorEmail = "catalog-seed-vendor@example.invalid";
const storeSlug = "load-test-demo-store";

const products = [
  {
    title: "VoltEdge 20W USB-C PD Charger",
    brand: "VoltEdge",
    description:
      "Compact 20W USB-C Power Delivery wall charger for compatible phones and small devices. Charger only; cable sold separately.",
    price: 1899,
    stock: 25,
    image: "/demo-products/voltedge-charger.svg",
  },
  {
    title: "VoltEdge Braided USB-C Cable (1.5 m)",
    brand: "VoltEdge",
    description:
      "Durable 1.5 metre braided USB-C to USB-C cable for charging and data transfer with compatible devices.",
    price: 599,
    stock: 50,
    image: "/demo-products/voltedge-cable.svg",
  },
  {
    title: "SonicPeak Bluetooth 5.3 Wireless Earbuds",
    brand: "SonicPeak",
    description:
      "Wireless in-ear earbuds with Bluetooth 5.3, a pocket charging case, and USB-C charging.",
    price: 3299,
    stock: 18,
    image: "/demo-products/sonicpeak-earbuds.svg",
  },
];

const ensureUser = async ({ email, name, role }) => {
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== role || existing.isBanned) {
      throw new Error(`Refusing to reuse the existing ${role} seed account`);
    }
    return existing;
  }

  return User.create({
    name,
    email,
    role,
    password: crypto.randomBytes(32).toString("base64url"),
  });
};

const ensureCategory = async ({ name, slug, parentCategory, createdBy }) => {
  const existing = await Category.findOne({
    $or: [{ name }, { slug }],
  });

  if (existing) {
    const existingParent = existing.parentCategory
      ? String(existing.parentCategory)
      : null;
    const expectedParent = parentCategory ? String(parentCategory) : null;
    if (
      existing.name !== name ||
      existing.slug !== slug ||
      existingParent !== expectedParent
    ) {
      throw new Error(`Category "${name}" exists with a different structure`);
    }
    return existing;
  }

  return Category.create({ name, slug, parentCategory, createdBy });
};

const ensureDemoVendor = async () => {
  let vendor = await Vendor.findOne({ storeSlug }).populate("user", "email role isBanned");

  if (vendor) {
    if (
      vendor.user?.email !== vendorEmail ||
      vendor.user?.role !== "vendor" ||
      vendor.user?.isBanned
    ) {
      throw new Error("Refusing to reuse a non-demo vendor with the demo store slug");
    }
    if (vendor.status !== "approved") {
      vendor.status = "approved";
      await vendor.save();
    }
    return vendor;
  }

  const user = await ensureUser({
    email: vendorEmail,
    name: "Load Test Demo Vendor",
    role: "vendor",
  });

  vendor = await Vendor.create({
    user: user._id,
    storeName: "Load Test Demo Store",
    storeSlug,
    storeDescription: "Synthetic vendor for local catalog and checkout testing.",
    phone: "0000000000",
    status: "approved",
    location: {
      latitude: 27.7172,
      longitude: 85.324,
      address: "Demo location",
      city: "Kathmandu",
      country: "Nepal",
    },
  });

  return vendor;
};

const seedCatalog = async () => {
  const admin = await ensureUser({
    email: adminEmail,
    name: "Load Test Catalog Admin",
    role: "admin",
  });

  const parent = await ensureCategory({
    name: "Electronics",
    slug: "electronics",
    parentCategory: null,
    createdBy: admin._id,
  });
  const subcategory = await ensureCategory({
    name: "Mobile Accessories",
    slug: "mobile-accessories",
    parentCategory: parent._id,
    createdBy: admin._id,
  });
  const vendor = await ensureDemoVendor();
  const savedProducts = [];

  for (const product of products) {
    let savedProduct = await Product.findOne({
      vendor: vendor._id,
      title: product.title,
    });

    if (savedProduct) {
      if (
        String(savedProduct.category) !== String(subcategory._id) ||
        savedProduct.brand !== product.brand
      ) {
        throw new Error(`Existing demo product "${product.title}" has conflicting data`);
      }
      if (!savedProduct.images.length) {
        savedProduct.images = [product.image];
        await savedProduct.save();
      }
    } else {
      const { image, ...productFields } = product;
      savedProduct = await Product.create({
        ...productFields,
        brandNormalized: product.brand.toLowerCase(),
        category: subcategory._id,
        vendor: vendor._id,
        images: [image],
        isPublished: true,
        moderationStatus: "approved",
        discountPercentage: 0,
        hasVariants: false,
        variants: [],
      });
    }

    savedProducts.push({
      name: savedProduct.title,
      brand: savedProduct.brand,
      price: savedProduct.price,
      stock: savedProduct.stock,
    });
  }

  console.log(
    JSON.stringify(
      {
        category: parent.name,
        subcategory: subcategory.name,
        store: vendor.storeName,
        products: savedProducts,
      },
      null,
      2
    )
  );
};

if (String(process.env.NODE_ENV || "").toLowerCase() === "production") {
  throw new Error("Catalog seed is disabled when NODE_ENV is production");
}
if (process.env.ENABLE_TEST_CATALOG_SEED !== "true") {
  throw new Error("Set ENABLE_TEST_CATALOG_SEED=true to seed the test catalog");
}

try {
  await connectDB();
  await seedCatalog();
} catch (error) {
  console.error("Catalog seed failed:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
