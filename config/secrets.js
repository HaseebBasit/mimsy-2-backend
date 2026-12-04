function getJwtSecret() {
  const secret = String(process.env.JWT_SECRET || "").trim();
  if (!secret) {
    throw new Error("JWT_SECRET environment variable is required.");
  }
  return secret;
}

function getEnvAdminAccessKey() {
  return String(process.env.ADMIN_ACCESS_KEY || "").trim();
}

function validateRequiredSecurityEnv() {
  const isProd =
    process.env.NODE_ENV === "production" || process.env.RENDER === "true";
  if (!String(process.env.JWT_SECRET || "").trim()) {
    throw new Error("FATAL: JWT_SECRET must be set before starting the server.");
  }
  if (isProd && !getEnvAdminAccessKey()) {
    throw new Error(
      "FATAL: ADMIN_ACCESS_KEY must be set in production before starting the server."
    );
  }
}

module.exports = {
  getJwtSecret,
  getEnvAdminAccessKey,
  validateRequiredSecurityEnv,
};
