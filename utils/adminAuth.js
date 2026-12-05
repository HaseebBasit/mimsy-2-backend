const jwt = require("jsonwebtoken");
const { getJwtSecret, getEnvAdminAccessKey } = require("../config/secrets");

function signAdminToken(userId) {
  return jwt.sign({ id: userId, role: "admin" }, getJwtSecret(), {
    expiresIn: "12h",
  });
}

/**
 * The access key an admin must present at login: the one saved from the admin
 * Settings screen, or ADMIN_ACCESS_KEY when none has been saved yet.
 */
function getEffectiveAdminAccessKey(settings) {
  return String(settings?.adminAccessKey || "").trim() || getEnvAdminAccessKey();
}

module.exports = {
  signAdminToken,
  getEffectiveAdminAccessKey,
};
