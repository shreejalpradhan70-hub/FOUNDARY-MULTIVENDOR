const required = (key) => {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
};

export function validateEnvironment() {
  required("MONGO_URI");
  required("JWT_SECRET");
  required("JWT_REFRESH_SECRET");

  if (process.env.NODE_ENV === "production") {
    if (process.env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must be at least 32 characters in production");
    }
    if (process.env.JWT_REFRESH_SECRET.length < 32) {
      throw new Error("JWT_REFRESH_SECRET must be at least 32 characters in production");
    }
  }
}
