import mongoose from "mongoose";

const newsletterSubscriptionSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true },
  },
  { timestamps: true }
);

newsletterSubscriptionSchema.index({ email: 1 }, { unique: true });

export default mongoose.model(
  "NewsletterSubscription",
  newsletterSubscriptionSchema
);
