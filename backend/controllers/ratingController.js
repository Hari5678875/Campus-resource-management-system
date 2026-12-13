const db = require("../config/db");

// Submit a rating
const createRating = async (req, res) => {
    try {
        const {
            transaction_id,
            reviewer_id,
            rating,
            feedback
        } = req.body;

        // Validate required fields
        if (!transaction_id || !reviewer_id || rating === undefined) {
            return res.status(400).json({
                message: "Transaction ID, reviewer ID and rating are required"
            });
        }

        // Validate rating
        const ratingValue = Number(rating);

        if (!Number.isInteger(ratingValue) ||
            ratingValue < 1 ||
            ratingValue > 5) {
            return res.status(400).json({
                message: "Rating must be between 1 and 5 stars"
            });
        }

        // Check transaction
        const [transactions] = await db.query(
            `SELECT *
             FROM transactions
             WHERE transaction_id = ?
             AND transaction_status = 'Completed'`,
            [transaction_id]
        );

        if (transactions.length === 0) {
            return res.status(404).json({
                message: "Completed transaction not found"
            });
        }

        const transaction = transactions[0];

        // Identify the other student
        let reviewed_user_id;

        if (Number(reviewer_id) === transaction.owner_id) {
            reviewed_user_id = transaction.receiver_id;
        } else if (Number(reviewer_id) === transaction.receiver_id) {
            reviewed_user_id = transaction.owner_id;
        } else {
            return res.status(403).json({
                message: "You are not a participant in this transaction"
            });
        }

        // Save rating
        const [result] = await db.query(
            `INSERT INTO ratings
             (transaction_id, reviewer_id, reviewed_user_id, rating, feedback)
             VALUES (?, ?, ?, ?, ?)`,
            [
                transaction_id,
                reviewer_id,
                reviewed_user_id,
                ratingValue,
                feedback ? feedback.trim() : null
            ]
        );

        // Notify reviewed student
        try {
            await db.query(
                `INSERT INTO notifications (user_id, title, message, type)
                 VALUES (?, ?, ?, 'rating')`,
                [
                    reviewed_user_id,
                    "New Rating Received!",
                    `You received a ${ratingValue}-star rating for your recent campus exchange!`
                ]
            );
        } catch (notifErr) {
            console.error("Failed to notify rated user:", notifErr.message);
        }

        res.status(201).json({
            message: "Rating submitted successfully!",
            rating_id: result.insertId,
            reviewed_user_id
        });

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "You have already rated this transaction"
            });
        }

        res.status(500).json({
            message: error.message
        });
    }
};

// Get ratings and reviews for a user
const getUserRatings = async (req, res) => {
    try {
        const { userId } = req.params;

        const [reviews] = await db.query(
            `SELECT
                rt.*,
                reviewer.full_name AS reviewer_name,
                r.title AS resource_title
             FROM ratings rt
             JOIN users reviewer ON rt.reviewer_id = reviewer.user_id
             JOIN transactions t ON rt.transaction_id = t.transaction_id
             JOIN resources r ON t.resource_id = r.resource_id
             WHERE rt.reviewed_user_id = ?
             ORDER BY rt.created_at DESC`,
            [userId]
        );

        const [stats] = await db.query(
            "SELECT AVG(rating) AS avg_rating, COUNT(*) AS count FROM ratings WHERE reviewed_user_id = ?",
            [userId]
        );

        res.json({
            average_rating: stats[0].avg_rating ? Number(stats[0].avg_rating).toFixed(1) : null,
            total_reviews: stats[0].count || 0,
            reviews
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    createRating,
    getUserRatings
};
