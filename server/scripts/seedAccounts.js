import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";
import Vendor from "../models/Vendor.js";

const required = (key) => {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`${key} must be set in server/.env`);
  return value;
};

const normalizeEmail = (email) => {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error("A valid seed account email is required");
  }
  return normalized;
};

const requireSeedPassword = (key) => {
  const password = required(key);
  if (password.length < 12) {
    throw new Error(`${key} must be at least 12 characters`);
  }
  return password;
};

const seedAdmin = async () => {
  const name = required("SEED_ADMIN_NAME");
  const email = normalizeEmail(required("SEED_ADMIN_EMAIL"));
  const password = requireSeedPassword("SEED_ADMIN_PASSWORD");
  const existing = await User.findOne({ email });

  if (existing) {
    if (existing.role !== "admin") {
      throw new Error("The configured admin email already belongs to a non-admin user");
    }
    console.log("Admin account already exists; no changes made.");
    return;
  }

  await User.create({ name, email, password, role: "admin" });
  console.log("Admin account created.");
};

const seedVendor = async () => {
  const name = required("SEED_VENDOR_NAME");
  const email = normalizeEmail(required("SEED_VENDOR_EMAIL"));
  const password = requireSeedPassword("SEED_VENDOR_PASSWORD");
  const storeName = required("SEED_VENDOR_STORE_NAME");
  const phone = required("SEED_VENDOR_PHONE").replace(/\D/g, "");

  if (phone.length < 7 || phone.length > 15) {
    throw new Error("SEED_VENDOR_PHONE must contain 7–15 digits");
  }

  const status = (process.env.SEED_VENDOR_STATUS || "pending").trim().toLowerCase();
  if (!["pending", "approved"].includes(status)) {
    throw new Error("SEED_VENDOR_STATUS must be pending or approved");
  }

  let user = await User.findOne({ email });
  const createdUser = !user;

  if (user && user.role !== "vendor") {
    throw new Error("The configured vendor email already belongs to a non-vendor user");
  }

  if (!user) {
    user = await User.create({ name, email, password, phone, role: "vendor" });
  }

  const existingVendor = await Vendor.findOne({ user: user._id });
  if (existingVendor) {
    console.log("Vendor account already exists; no changes made.");
    return;
  }

  const slugBase =
    storeName.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-") ||
    "vendor";

  try {
    await Vendor.create({
      user: user._id,
      storeName,
      storeSlug: `${slugBase}-${user._id.toString().slice(-4)}`,
      phone,
      status,
      location: {
        latitude: 27.7172,
        longitude: 85.324,
        address: "",
        city: "Kathmandu",
        country: "Nepal",
      },
    });
  } catch (error) {
    if (createdUser) await User.deleteOne({ _id: user._id });
    throw error;
  }

  console.log(`Vendor account created with ${status} approval status.`);
};

const main = async () => {
  if (!process.env.MONGO_URI?.trim()) {
    throw new Error("MONGO_URI must be set in server/.env");
  }

  const mode = process.argv[2] || "all";
  if (!["admin", "vendor", "all"].includes(mode)) {
    throw new Error("Usage: node scripts/seedAccounts.js [admin|vendor|all]");
  }

  await mongoose.connect(process.env.MONGO_URI, {
    maxPoolSize: 2,
    serverSelectionTimeoutMS: 5000,
    family: 4,
  });
  console.log("Connected to MongoDB.");

  if (mode === "admin" || mode === "all") await seedAdmin();
  if (mode === "vendor" || mode === "all") await seedVendor();
};

main()
  .catch((error) => {
    console.error("Seed import failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
