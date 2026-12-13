const express = require("express");
const router = express.Router();

const {
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead
} = require("../controllers/notificationController");

router.get("/:userId", getNotifications);
router.put("/:id/read", markNotificationRead);
router.put("/user/:userId/read-all", markAllNotificationsRead);

module.exports = router;
