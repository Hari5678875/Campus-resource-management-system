const db = require("../config/db");

// Get notifications for a user
const getNotifications = async (req, res) => {
    try {
        const { userId } = req.params;

        const [notifications] = await db.query(
            `SELECT *
             FROM notifications
             WHERE user_id = ?
             ORDER BY created_at DESC
             LIMIT 50`,
            [userId]
        );

        const [unread] = await db.query(
            "SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = ? AND is_read = FALSE",
            [userId]
        );

        res.json({
            notifications,
            unread_count: unread[0].unread_count || 0
        });

    } catch (error) {
        res.status(500).json({
            message: error.message
        });
    }
};

// Mark single notification as read
const markNotificationRead = async (req, res) => {
    try {
        const { id } = req.params;
        const { user_id } = req.body;

        const query = user_id
            ? "UPDATE notifications SET is_read = TRUE WHERE notification_id = ? AND user_id = ?"
            : "UPDATE notifications SET is_read = TRUE WHERE notification_id = ?";
        const params = user_id ? [id, user_id] : [id];

        const [result] = await db.query(query, params);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Notification not found"
            });
        }

        res.json({
            message: "Notification marked as read successfully"
        });

    } catch (error) {
        res.status(500).json({
            message: error.message
        });
    }
};

// Mark all notifications as read for a user
const markAllNotificationsRead = async (req, res) => {
    try {
        const { userId } = req.params;

        await db.query(
            "UPDATE notifications SET is_read = TRUE WHERE user_id = ?",
            [userId]
        );

        res.json({
            message: "All notifications marked as read"
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead
};
