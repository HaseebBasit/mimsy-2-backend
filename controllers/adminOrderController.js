const { resolveMeetingDetails } = require("../utils/placeholders");
const Order = require("../models/Order");
const LiveBooking = require("../models/LiveBooking");
const InstructorSettings = require("../models/InstructorSettings");
const { unlockOrderOnStudentAccount } = require("./adminController");
const { normalizePaymentMethod } = require("../utils/paymentMethod");
const {
  incrementApprovedOrderCatalogCounters,
} = require("../utils/patternHelpers");
const {
  notifyOrderApproved,
  notifyLiveSessionConfirmed,
} = require("../utils/studentEmails");

function formatPaymentMethod(method) {
  return normalizePaymentMethod(method);
}

function buildOrderCode(idStr) {
  const tail = String(idStr || "").slice(-4);
  const parsed = parseInt(tail, 16);
  const num = Number.isNaN(parsed) ? 4920 : (parsed % 8999) + 1000;
  return `#ORD-${num}`;
}

async function buildUnifiedLedgerRecords({ status = "all", search = "", range = "30d" } = {}) {
  const [orders, bookings] = await Promise.all([
    Order.find({}).populate("userId", "name email").sort({ createdAt: -1 }),
    LiveBooking.find({
      status: { $in: ["pending_verification", "confirmed", "completed", "rejected"] },
    })
      .populate("userId", "name email")
      .sort({ createdAt: -1 }),
  ]);

  const orderTrxSet = new Set(
    orders
      .map((o) => String(o.transactionId || o.transactionRef || "").trim())
      .filter(Boolean)
  );

  const normalizedOrders = orders.map((o) => ({
    id: String(o._id),
    sourceType: "order",
    orderCode: buildOrderCode(o._id),
    createdAt: o.createdAt,
    studentName: o.userId?.name || "Student",
    studentEmail: o.userId?.email || "",
    itemType: o.itemType,
    itemTitle: o.itemTitle || o.itemId,
    tier: o.tier || "standard",
    paymentMethod: formatPaymentMethod(o.paymentMethod),
    amountUSD: Number(o.amountUSD) || 0,
    amountPKR: Number(o.amountPKR) || 0,
    transactionId: o.transactionId || o.transactionRef || "N/A",
    receiptImageUrl: o.receiptImageUrl || "",
    status: o.status, // 'pending' | 'approved' | 'rejected'
    adminNote: o.adminNote || "",
  }));

  const normalizedBookings = bookings
    .filter((b) => {
      const trx = String(b.transactionId || "").trim();
      return !trx || !orderTrxSet.has(trx);
    })
    .map((b) => ({
      id: String(b._id),
      sourceType: "live_booking",
      orderCode: buildOrderCode(b._id),
      createdAt: b.createdAt,
      studentName: b.studentName || b.userId?.name || "Student",
      studentEmail: b.userId?.email || "",
      itemType: "live_session",
      itemTitle: `1-on-1 Live: ${b.topic}`,
      tier: b.platform || "Google Meet",
      paymentMethod: formatPaymentMethod(b.paymentMethod),
      amountUSD: 45,
      amountPKR: 12500,
      transactionId: b.transactionId || "N/A",
      receiptImageUrl: b.receiptImageUrl || "",
      status:
        b.status === "pending_verification"
          ? "pending"
          : b.status === "rejected"
            ? "rejected"
            : "approved",
      adminNote: "",
    }));

  const allCombined = [...normalizedOrders, ...normalizedBookings].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const cutoffMs =
    range === "30d" ? Date.now() - 30 * 24 * 60 * 60 * 1000 : 0;
  const ranged = cutoffMs
    ? allCombined.filter(
        (item) => new Date(item.createdAt).getTime() >= cutoffMs
      )
    : allCombined;

  const counts = {
    all: ranged.length,
    pending: ranged.filter((i) => i.status === "pending").length,
    approved: ranged.filter((i) => i.status === "approved").length,
    rejected: ranged.filter((i) => i.status === "rejected").length,
  };

  const q = String(search || "").trim().toLowerCase();
  const filtered = ranged.filter((item) => {
    const matchesStatus =
      status === "pending"
        ? item.status === "pending"
        : status === "approved"
          ? item.status === "approved"
          : status === "rejected"
            ? item.status === "rejected"
            : true;

    if (!matchesStatus) return false;
    if (!q) return true;

    return (
      item.orderCode.toLowerCase().includes(q) ||
      item.studentName.toLowerCase().includes(q) ||
      item.studentEmail.toLowerCase().includes(q) ||
      item.itemTitle.toLowerCase().includes(q) ||
      item.transactionId.toLowerCase().includes(q)
    );
  });

  return { orders: filtered, counts };
}

async function getAdminOrders(req, res) {
  try {
    const result = await buildUnifiedLedgerRecords({
      status: req.query.status,
      search: req.query.search,
      range: req.query.range || "30d",
    });
    return res.json(result);
  } catch (error) {
    return res.status(500).json({
      message: "Failed to load admin order ledger.",
    });
  }
}

async function verifyAdminOrder(req, res) {
  try {
    const { id } = req.params;
    const { action, adminNote } = req.body;
    if (action !== "approve" && action !== "reject") {
      return res
        .status(400)
        .json({ message: "action must be 'approve' or 'reject'." });
    }

    const order = await Order.findById(id).populate("userId", "name email");
    if (order) {
      const wasAlreadyApproved = order.status === "approved";
      order.status = action === "approve" ? "approved" : "rejected";
      if (typeof adminNote === "string") {
        order.adminNote = adminNote.trim();
      }
      await order.save();

      if (action === "approve") {
        const booking = await unlockOrderOnStudentAccount(order);
        await incrementApprovedOrderCatalogCounters(order, wasAlreadyApproved);
        if (!wasAlreadyApproved) {
          notifyOrderApproved({ order, student: order.userId, booking });
        }
      }

      const ledger = await buildUnifiedLedgerRecords({ range: "30d" });
      return res.json({
        order: {
          id: String(order._id),
          orderCode: buildOrderCode(order._id),
          status: order.status,
          adminNote: order.adminNote || "",
        },
        pendingManualReceipts: ledger.counts.pending,
      });
    }

    const booking = await LiveBooking.findById(id).populate(
      "userId",
      "name email"
    );
    if (!booking) {
      return res.status(404).json({ message: "Order or booking not found." });
    }
    const wasConfirmed = ["confirmed", "upcoming"].includes(booking.status);

    if (action === "approve") {
      const settings =
        (await InstructorSettings.findOne({ key: "default" })) ||
        (await InstructorSettings.create({ key: "default" }));
      const meeting = resolveMeetingDetails(settings, booking.platform);
      booking.status = "confirmed";
      booking.meetingLink = meeting.meetingLink;
      booking.meetingId = meeting.meetingId;
      booking.meetingPasscode = meeting.meetingPasscode;
      booking.passcode = meeting.meetingPasscode;
    } else {
      booking.status = "rejected";
      booking.meetingLink = "";
      booking.meetingPasscode = "";
      booking.passcode = "";
    }

    await booking.save();
    if (action === "approve" && !wasConfirmed) {
      notifyLiveSessionConfirmed({ booking, student: booking.userId });
    }
    const ledger = await buildUnifiedLedgerRecords({ range: "30d" });

    return res.json({
      order: {
        id: String(booking._id),
        orderCode: buildOrderCode(booking._id),
        status: booking.status === "rejected" ? "rejected" : "approved",
        adminNote: adminNote || "",
      },
      pendingManualReceipts: ledger.counts.pending,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Could not verify payment receipt.",
    });
  }
}

function escapeCsvCell(value) {
  let str = String(value ?? "");
  // Neutralise spreadsheet formulas (CSV injection) from student-supplied text.
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function exportAdminOrdersCsv(req, res) {
  try {
    const { orders } = await buildUnifiedLedgerRecords({
      status: req.query.status,
      search: req.query.search,
      range: req.query.range || "30d",
    });

    const header = [
      "Order ID",
      "Date",
      "Student Name",
      "Email",
      "Item & Tier",
      "Method",
      "Amount USD",
      "Amount PKR",
      "Transaction ID",
      "Status",
    ].join(",");

    const rows = orders.map((item) =>
      [
        item.orderCode,
        new Date(item.createdAt).toISOString().slice(0, 10),
        item.studentName,
        item.studentEmail,
        `${item.itemTitle} (${item.tier})`,
        item.paymentMethod,
        item.amountUSD.toFixed(2),
        item.amountPKR,
        item.transactionId,
        item.status,
      ]
        .map(escapeCsvCell)
        .join(",")
    );

    const csvContent = [header, ...rows].join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="mimsy-orders-ledger.csv"'
    );
    return res.send(csvContent);
  } catch (error) {
    return res.status(500).json({
      message: "Could not export orders CSV.",
    });
  }
}

module.exports = {
  getAdminOrders,
  verifyAdminOrder,
  exportAdminOrdersCsv,
};
