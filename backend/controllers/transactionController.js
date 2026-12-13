const db = require("../config/db");

// Safe notification insert helper (works whether 'type' column exists or not)
const sendSafeNotification = async (client, userId, title, message, type = 'general') => {
    try {
        await client.query(
            `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
            [userId, title, message, type]
        );
    } catch (e1) {
        try {
            await client.query(
                `INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)`,
                [userId, title, message]
            );
        } catch (e2) {
            console.warn("Notification insert skipped:", e2.message);
        }
    }
};

// Get all transactions
const getTransactions = async (req, res) => {
    try {
        const [transactions] = await db.query(`
            SELECT
                t.*,
                r.title AS resource_title,
                r.category AS resource_category,
                owner.full_name AS owner_name,
                owner.email AS owner_email,
                receiver.full_name AS receiver_name,
                receiver.email AS receiver_email
            FROM transactions t
            JOIN resources r ON t.resource_id = r.resource_id
            JOIN users owner ON t.owner_id = owner.user_id
            JOIN users receiver ON t.receiver_id = receiver.user_id
            ORDER BY t.created_at DESC
        `);
        res.json(transactions);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get single transaction by ID
const getTransactionById = async (req, res) => {
    try {
        const { id } = req.params;
        const [transactions] = await db.query(`
            SELECT
                t.*,
                r.title AS resource_title,
                r.category AS resource_category,
                owner.full_name AS owner_name,
                owner.email AS owner_email,
                receiver.full_name AS receiver_name,
                receiver.email AS receiver_email
            FROM transactions t
            JOIN resources r ON t.resource_id = r.resource_id
            JOIN users owner ON t.owner_id = owner.user_id
            JOIN users receiver ON t.receiver_id = receiver.user_id
            WHERE t.transaction_id = ?
        `, [id]);
        if (transactions.length === 0) {
            return res.status(404).json({ message: "Transaction not found" });
        }
        res.json(transactions[0]);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Create a transaction from an accepted request
const createTransaction = async (req, res) => {
    try {
        const { request_id } = req.body;
        if (!request_id) {
            return res.status(400).json({ message: "Request ID is required" });
        }
        const [requests] = await db.query(`
            SELECT
                rq.request_id,
                rq.resource_id,
                rq.owner_id,
                rq.requester_id,
                rq.meeting_location,
                rq.meeting_time,
                r.transaction_type,
                r.final_listing_price,
                r.pickup_location,
                r.meeting_time_window
            FROM requests rq
            JOIN resources r ON rq.resource_id = r.resource_id
            WHERE rq.request_id = ?
            AND rq.request_status = 'Accepted'`, [request_id]);
        if (requests.length === 0) {
            return res.status(404).json({ message: "Accepted request not found" });
        }
        const request = requests[0];
        const [existing] = await db.query("SELECT transaction_id FROM transactions WHERE request_id = ?", [request_id]);
        if (existing.length > 0) {
            return res.json({ message: "Transaction already exists", transaction_id: existing[0].transaction_id });
        }
        let txResult;
        try {
            const [r] = await db.query(`
                INSERT INTO transactions (
                    request_id,
                    resource_id,
                    owner_id,
                    receiver_id,
                    transaction_type,
                    agreed_price,
                    meeting_location,
                    meeting_time
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    request.request_id,
                    request.resource_id,
                    request.owner_id,
                    request.requester_id,
                    request.transaction_type,
                    request.final_listing_price,
                    request.meeting_location || request.pickup_location || "Near Central Library (Main Entrance)",
                    request.meeting_time || request.meeting_time_window || "11:00 AM (College Timings: 9 AM - 5 PM)"
                ]);
            txResult = r;
        } catch (colErr) {
            const [r] = await db.query(`
                INSERT INTO transactions (
                    request_id,
                    resource_id,
                    owner_id,
                    receiver_id,
                    transaction_type,
                    agreed_price
                ) VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    request.request_id,
                    request.resource_id,
                    request.owner_id,
                    request.requester_id,
                    request.transaction_type,
                    request.final_listing_price
                ]);
            txResult = r;
        }
        res.status(201).json({ message: "Transaction created successfully", transaction_id: txResult.insertId });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Confirm physical exchange (Dual confirmation protocol)
const confirmTransaction = async (req, res) => {
    const connection = await db.getConnection();
    try {
        const { user_id } = req.body;
        const { id } = req.params;
        const effectiveUserId = req.user ? req.user.user_id : Number(user_id);

        if (!effectiveUserId) {
            return res.status(400).json({ message: "User ID is required" });
        }
        await connection.beginTransaction();
        const [transactions] = await connection.query(`
            SELECT t.*, r.title AS resource_title
            FROM transactions t
            JOIN resources r ON t.resource_id = r.resource_id
            WHERE t.transaction_id = ?
            FOR UPDATE`, [id]);
        if (transactions.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: "Transaction not found" });
        }
        const transaction = transactions[0];
        if (transaction.transaction_status === "Completed") {
            await connection.rollback();
            return res.status(400).json({ message: "Transaction is already completed" });
        }
        const userIdNum = Number(effectiveUserId);
        if (userIdNum === transaction.owner_id) {
            await connection.query(`UPDATE transactions SET owner_confirmed = TRUE WHERE transaction_id = ?`, [id]);
            await sendSafeNotification(
                connection,
                transaction.receiver_id,
                "Handover Confirmed by Owner",
                `The owner confirmed handover of "${transaction.resource_title}". Please confirm once you have received it.`,
                "transaction"
            );
        } else if (userIdNum === transaction.receiver_id) {
            await connection.query(`UPDATE transactions SET receiver_confirmed = TRUE WHERE transaction_id = ?`, [id]);
            await sendSafeNotification(
                connection,
                transaction.owner_id,
                "Receipt Confirmed by Student",
                `The student confirmed receiving "${transaction.resource_title}".`,
                "transaction"
            );
        } else {
            await connection.rollback();
            return res.status(403).json({ message: "You are not a participant in this transaction" });
        }
        const [updatedTransactions] = await connection.query(`SELECT owner_confirmed, receiver_confirmed FROM transactions WHERE transaction_id = ?`, [id]);
        const updated = updatedTransactions[0];
        if (updated.owner_confirmed && updated.receiver_confirmed) {
            await connection.query(`UPDATE transactions SET transaction_status = 'Completed', completed_at = CURRENT_TIMESTAMP WHERE transaction_id = ?`, [id]);
            const resourceStatus = transaction.transaction_type === "Donate" ? "Donated" : (transaction.transaction_type === "Borrow" ? "Borrowed" : "Exchanged");
            await connection.query(`UPDATE resources SET status = ? WHERE resource_id = ?`, [resourceStatus, transaction.resource_id]);
            try {
                await connection.query(`UPDATE requests SET request_status = 'Cancelled' WHERE resource_id = ? AND request_status = 'Pending'`, [transaction.resource_id]);
            } catch (ignoreErr) {}
            await sendSafeNotification(
                connection,
                transaction.owner_id,
                "Exchange Completed!",
                `Your exchange of "${transaction.resource_title}" is complete. Leave a rating to build campus trust!`,
                "rating"
            );
            await sendSafeNotification(
                connection,
                transaction.receiver_id,
                "Exchange Completed!",
                `Your exchange of "${transaction.resource_title}" is complete. Leave a rating to build campus trust!`,
                "rating"
            );
            await connection.commit();
            return res.json({
                message: "Both students confirmed! Physical exchange completed successfully. Item is now marked as Already Exchanged.",
                transaction_status: "Completed",
                owner_confirmed: true,
                receiver_confirmed: true,
                resource_id: transaction.resource_id,
                resource_status: resourceStatus
            });
        }
        await connection.commit();
        res.json({
            message: "Your confirmation has been recorded. Waiting for the other student to confirm.",
            owner_confirmed: Boolean(updated.owner_confirmed),
            receiver_confirmed: Boolean(updated.receiver_confirmed),
            transaction_status: "Pending"
        });
    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

// ------------------------------------------------
// Seller selects a discount (2%, 5%, 8%)
const setBargain = async (req, res) => {
    const { id } = req.params; // transaction_id
    const { discount } = req.body; // expected: 2, 5, or 8
    const allowed = [2, 5, 8];
    if (!allowed.includes(Number(discount))) {
        return res.status(400).json({ message: 'Invalid discount value' });
    }
    const [tx] = await db.query(`SELECT agreed_price FROM transactions WHERE transaction_id = ?`, [id]);
    if (!tx.length) return res.status(404).json({ message: 'Transaction not found' });
    const price = Number(tx[0].agreed_price);
    const newPrice = Number((price * (1 - discount / 100)).toFixed(2));
    await db.query(`UPDATE transactions SET bargain_discount = ?, final_listing_price = ?, seller_confirmed = TRUE WHERE transaction_id = ?`, [discount, newPrice, id]);
    res.json({ message: 'Bargain applied', discount, final_listing_price: newPrice });
};

// ------------------------------------------------
// Buyer accepts the negotiated price
const acceptBargain = async (req, res) => {
    const { id } = req.params; // transaction_id
    await db.query(`UPDATE transactions SET buyer_confirmed = TRUE WHERE transaction_id = ?`, [id]);
    const [rows] = await db.query(`SELECT seller_confirmed, buyer_confirmed FROM transactions WHERE transaction_id = ?`, [id]);
    if (rows[0].seller_confirmed && rows[0].buyer_confirmed) {
        await db.query(`UPDATE transactions SET transaction_status = 'Completed', completed_at = CURRENT_TIMESTAMP WHERE transaction_id = ?`, [id]);
    }
    res.json({ message: 'Buyer accepted the bargain' });
};

// ------------------------------------------------
// Return seller's phone number after completion
const getContact = async (req, res) => {
    const { id } = req.params; // transaction_id
    const [tx] = await db.query(`SELECT transaction_status, owner_id FROM transactions WHERE transaction_id = ?`, [id]);
    if (!tx.length) return res.status(404).json({ message: 'Transaction not found' });
    if (tx[0].transaction_status !== 'Completed') {
        return res.status(403).json({ message: 'Contact info not available yet' });
    }
    const [owner] = await db.query(`SELECT phone_number FROM users WHERE user_id = ?`, [tx[0].owner_id]);
    res.json({ phone_number: owner[0]?.phone_number || null });
};

// Get transaction history for a user
const getTransactionHistory = async (req, res) => {
    try {
        const { userId } = req.params;
        let transactions = [];
        try {
            const [txRows] = await db.query(`
                SELECT
                    t.*,
                    COALESCE(t.seller_phone, owner.phone_number) AS seller_phone,
                    owner.phone_number AS owner_phone,
                    receiver.phone_number AS receiver_phone,
                    COALESCE(t.meeting_location, r.pickup_location, 'Near Central Library (Main Entrance)') AS meeting_location,
                    COALESCE(t.meeting_time, r.meeting_time_window, '11:00 AM (College Timings: 9 AM - 5 PM)') AS meeting_time,
                    r.title AS resource_title,
                    r.category AS resource_category,
                    owner.full_name AS owner_name,
                    receiver.full_name AS receiver_name,
                    (SELECT rating FROM ratings WHERE transaction_id = t.transaction_id AND reviewer_id = ?) AS user_rating
                FROM transactions t
                JOIN resources r ON t.resource_id = r.resource_id
                JOIN users owner ON t.owner_id = owner.user_id
                JOIN users receiver ON t.receiver_id = receiver.user_id
                WHERE t.owner_id = ? OR t.receiver_id = ?
                ORDER BY t.created_at DESC`, [userId, userId, userId]);
            transactions = txRows;
        } catch (innerErr) {
            const [txFallback] = await db.query(`
                SELECT
                    t.*,
                    COALESCE(t.meeting_location, r.pickup_location, 'Near Central Library (Main Entrance)') AS meeting_location,
                    COALESCE(t.meeting_time, r.meeting_time_window, '11:00 AM (College Timings: 9 AM - 5 PM)') AS meeting_time,
                    r.title AS resource_title,
                    r.category AS resource_category,
                    owner.full_name AS owner_name,
                    receiver.full_name AS receiver_name,
                    (SELECT rating FROM ratings WHERE transaction_id = t.transaction_id AND reviewer_id = ?) AS user_rating
                FROM transactions t
                JOIN resources r ON t.resource_id = r.resource_id
                JOIN users owner ON t.owner_id = owner.user_id
                JOIN users receiver ON t.receiver_id = receiver.user_id
                WHERE t.owner_id = ? OR t.receiver_id = ?
                ORDER BY t.created_at DESC`, [userId, userId, userId]);
            transactions = txFallback;
        }
        res.json(transactions);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getTransactions,
    getTransactionById,
    createTransaction,
    confirmTransaction,
    getTransactionHistory,
    setBargain,
    acceptBargain,
    getContact
};