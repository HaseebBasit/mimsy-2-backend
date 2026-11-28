const express = require("express");
const {
  getPublicReceivingAccounts,
} = require("../controllers/adminSettingsController");

const router = express.Router();

router.get("/receiving-accounts", getPublicReceivingAccounts);

module.exports = router;
