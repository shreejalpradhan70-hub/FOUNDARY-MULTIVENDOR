import User from "../models/User.js";
import Vendor from "../models/Vendor.js";
import Cart from "../models/Cart.js";
import Chat from "../models/Chat.js";
import Coupon from "../models/Coupon.js";
import CouponRedemption from "../models/CouponRedemption.js";
import Product from "../models/Product.js";
import Review from "../models/Review.js";
import Wishlist from "../models/Wishlist.js";
import crypto from "node:crypto";
// import { escapeRegex } from "../utils/escapeRegex.js";

export const getAllUsers = async (req, res) => {
  try {
    const { role = "", search = "" } = req.query;
    const filter = { deletedAt: null };

    if (role && ["customer", "vendor", "admin"].includes(role)) {
      filter.role = role;
    }

    const searchTerm = search.trim();
    if (searchTerm) {
      filter.$text = { $search: searchTerm };
    }

    const users = await User.find(filter)
      .select("-password -refreshToken -resetPasswordToken -resetPasswordExpires")
      .sort({ createdAt: -1 });

    res.json(users);
  } catch (error) {
    console.error("Get all users error:", error);
    res.status(500).json({ message: error.message || "Failed to load users" });
  }
};

export const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select(
      "-password -refreshToken -resetPasswordToken -resetPasswordExpires"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (user.deletedAt) {
      return res.status(404).json({ message: "User not found" });
    }

    let vendorProfile = null;
    if (user.role === "vendor") {
      vendorProfile = await Vendor.findOne({ user: user._id });
    }

    res.json({ user, vendorProfile });
  } catch (error) {
    console.error("Get user error:", error);

    if (error.name === "CastError") {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    res.status(500).json({ message: error.message || "Failed to load user" });
  }
};

export const banUser = async (req, res) => {
  try {
    if (req.params.id === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot ban your own account" });
    }

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (user.deletedAt) {
      return res.status(409).json({ message: "Deleted accounts cannot be modified" });
    }

    if (user.role === "admin") {
      return res.status(403).json({ message: "Cannot ban an admin account" });
    }

    user.isBanned = true;
    await user.save();

    res.json({ message: "User banned successfully", user: { ...user.toObject(), password: undefined } });
  } catch (error) {
    console.error("Ban user error:", error);

    if (error.name === "CastError") {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    res.status(500).json({ message: error.message || "Failed to ban user" });
  }
};

export const unbanUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (user.deletedAt) {
      return res.status(409).json({ message: "Deleted accounts cannot be restored" });
    }

    user.isBanned = false;
    await user.save();

    res.json({ message: "User unbanned successfully", user: { ...user.toObject(), password: undefined } });
  } catch (error) {
    console.error("Unban user error:", error);

    if (error.name === "CastError") {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    res.status(500).json({ message: error.message || "Failed to unban user" });
  }
};

export const deleteUser = async (req, res) => {
  try {
    if (req.params.id === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot delete your own account" });
    }

    const user = await User.findById(req.params.id).select("+refreshToken");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (user.deletedAt) {
      return res.status(409).json({ message: "User account is already deleted" });
    }
    if (user.role === "admin") {
      return res.status(403).json({ message: "Cannot delete an admin account" });
    }

    const vendor = user.role === "vendor"
      ? await Vendor.findOne({ user: user._id })
      : null;

    if (vendor) {
      await Promise.all([
        Product.updateMany(
          { vendor: vendor._id },
          { $set: { isPublished: false } }
        ),
        Coupon.updateMany(
          { vendor: vendor._id },
          { $set: { isActive: false } }
        ),
      ]);
      vendor.phone = "0000000000";
      vendor.location = {
        latitude: 27.7172,
        longitude: 85.324,
        address: "",
        city: "Kathmandu",
        country: "Nepal",
      };
      await vendor.save();
    }

    await Promise.all([
      Cart.deleteOne({ user: user._id }),
      Wishlist.deleteOne({ user: user._id }),
      Chat.deleteMany({
        $or: [
          { customer: user._id },
          { admin: user._id },
          { "messages.sender": user._id },
        ],
      }),
      Review.deleteMany({ user: user._id }),
      CouponRedemption.deleteMany({ user: user._id }),
    ]);

    user.name = "Deleted User";
    user.email = `deleted-${user._id}@deleted.invalid`;
    user.phone = "";
    user.password = crypto.randomBytes(32).toString("base64url");
    user.isBanned = true;
    user.deletedAt = new Date();
    user.sessionVersion = Number(user.sessionVersion || 0) + 1;
    user.refreshToken = undefined;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    res.json({
      message: "User account deleted; business history has been retained.",
    });
  } catch (error) {
    console.error("Delete user account error:", error);

    if (error.name === "CastError") {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    res.status(500).json({ message: error.message || "Failed to delete user" });
  }
};
