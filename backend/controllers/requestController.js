const db = require("../config/db");
const { calculateBorrowPrice } = require("./resourceController");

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

// Get all resource requests (admin/global)
const getRequests = async (req, res) => {
    try {
        const [requests] = await db.query(`
            SELECT
                rq.*,
                r.title AS resource_title,
                r.transaction_type,
                r.final_listing_price,
                requester.full_name AS requester_name,
                requester.email AS requester_email,
                owner.full_name AS owner_name,
                owner.email AS owner_email
            FROM requests rq
            JOIN resources r
                ON rq.resource_id = r.resource_id
            JOIN users requester
                ON rq.requester_id = requester.user_id
            JOIN users owner
                ON rq.owner_id = owner.user_id
            ORDER BY rq.requested_at DESC
        `);

        res.json(requests);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get requests for a specific user (both incoming to their items and outgoing from them)
const getUserRequests = async (req, res) => {
    try {
        const { userId } = req.params;

        // Incoming requests: where the active user is the item owner
        const [incoming] = await db.query(`
            SELECT
                rq.*,
                r.title AS resource_title,
                r.category AS resource_category,
                r.transaction_type,
                r.final_listing_price,
                r.status AS resource_status,
                r.pickup_location,
                requester.full_name AS requester_name,
                requester.email AS requester_email,
                t.transaction_id,
                t.transaction_status,
                t.owner_confirmed,
                t.receiver_confirmed
            FROM requests rq
            JOIN resources r ON rq.resource_id = r.resource_id
            JOIN users requester ON rq.requester_id = requester.user_id
            LEFT JOIN transactions t ON t.request_id = rq.request_id
            WHERE rq.owner_id = ?
            ORDER BY rq.requested_at DESC
        `, [userId]);

        // Outgoing requests: where the active user is the requester
        let outgoing = [];
        try {
            const [outRows] = await db.query(`
                SELECT
                    rq.*,
                    r.title AS resource_title,
                    r.category AS resource_category,
                    r.transaction_type,
                    r.final_listing_price,
                    r.status AS resource_status,
                    r.pickup_location,
                    owner.full_name AS owner_name,
                    owner.email AS owner_email,
                    COALESCE(rq.seller_phone, owner.phone_number) AS seller_phone,
                    owner.phone_number AS owner_phone,
                    t.transaction_id,
                    t.transaction_status,
                    t.owner_confirmed,
                    t.receiver_confirmed
                FROM requests rq
                JOIN resources r ON rq.resource_id = r.resource_id
                JOIN users owner ON rq.owner_id = owner.user_id
                LEFT JOIN transactions t ON t.request_id = rq.request_id
                WHERE rq.requester_id = ?
                ORDER BY rq.requested_at DESC
            `, [userId]);
            outgoing = outRows;
        } catch (outErr) {
            const [outFallback] = await db.query(`
                SELECT
                    rq.*,
                    r.title AS resource_title,
                    r.category AS resource_category,
                    r.transaction_type,
                    r.final_listing_price,
                    r.status AS resource_status,
                    r.pickup_location,
                    owner.full_name AS owner_name,
                    owner.email AS owner_email,
                    t.transaction_id,
                    t.transaction_status,
                    t.owner_confirmed,
                    t.receiver_confirmed
                FROM requests rq
                JOIN resources r ON rq.resource_id = r.resource_id
                JOIN users owner ON rq.owner_id = owner.user_id
                LEFT JOIN transactions t ON t.request_id = rq.request_id
                WHERE rq.requester_id = ?
                ORDER BY rq.requested_at DESC
            `, [userId]);
            outgoing = outFallback;
        }

        res.json({
            incoming,
            outgoing
        });
    } catch (error) {
        console.error("Get user requests error:", error);
        res.status(500).json({ message: error.message });
    }
};

// Create a new resource request
const createRequest = async (req, res) => {
    try {
        const {
            resource_id,
            requester_id,
            request_message,
            message,
            requested_days,
            proposed_price
        } = req.body;

        const effectiveRequesterId = req.user ? req.user.user_id : Number(requester_id);
        const finalMessage = (request_message || message || "").trim();

        if (!resource_id || !effectiveRequesterId) {
            return res.status(400).json({
                message: "Resource ID and requester ID are required"
            });
        }

        // Check whether the resource exists
        const [resources] = await db.query(
            `SELECT resource_id, title, user_id, status, is_paused, transaction_type, original_price, working_condition, physical_condition, final_listing_price
             FROM resources
             WHERE resource_id = ?`,
            [resource_id]
        );

        if (resources.length === 0) {
            return res.status(404).json({
                message: "Resource not found"
            });
        }

        const resource = resources[0];
        const owner_id = resource.user_id;

        if (owner_id === Number(effectiveRequesterId)) {
            return res.status(400).json({
                message: "You cannot request your own resource"
            });
        }

        if (resource.status !== "Available" || resource.is_paused) {
            return res.status(400).json({
                message: "This resource is not currently available for requests"
            });
        }

        // Check for an existing pending request
        const [existingRequests] = await db.query(
            `SELECT request_id
             FROM requests
             WHERE resource_id = ?
             AND requester_id = ?
             AND request_status = 'Pending'`,
            [resource_id, effectiveRequesterId]
        );

        if (existingRequests.length > 0) {
            return res.status(409).json({
                message: "You already have a pending request for this resource"
            });
        }

        // Enforce safe college meeting locations & timings
        const safeMeetingLocation = (req.body.meeting_location || "Near Central Library (Main Entrance)").trim();
        const safeMeetingTime = (req.body.meeting_time || "11:00 AM (College Timings: 9 AM - 5 PM)").trim();

        // Compute day-based Borrow fee server-side if requested_days provided
        const reqDaysVal = requested_days != null && Number(requested_days) >= 1 ? Math.round(Number(requested_days)) : null;
        let finalProposedPrice = proposed_price != null && proposed_price !== "" ? Number(proposed_price) : null;
        if (resource.transaction_type === "Borrow" && reqDaysVal && resource.original_price) {
            finalProposedPrice = calculateBorrowPrice({
                original_price: resource.original_price,
                borrow_days: reqDaysVal,
                working_condition: resource.working_condition,
                physical_condition: resource.physical_condition
            });
        }

        // Insert the request
        let result;
        try {
            const [resRows] = await db.query(
                `INSERT INTO requests
                 (resource_id, requester_id, owner_id, request_message, meeting_location, meeting_time, requested_days, proposed_price)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    resource_id,
                    effectiveRequesterId,
                    owner_id,
                    finalMessage || null,
                    safeMeetingLocation,
                    safeMeetingTime,
                    reqDaysVal,
                    finalProposedPrice
                ]
            );
            result = resRows;
        } catch (colErr) {
            // Fallback if columns not migrated yet
            const [fallbackRows] = await db.query(
                `INSERT INTO requests
                 (resource_id, requester_id, owner_id, request_message)
                 VALUES (?, ?, ?, ?)`,
                [
                    resource_id,
                    effectiveRequesterId,
                    owner_id,
                    finalMessage || null
                ]
            );
            result = fallbackRows;
        }

        // Get requester name for notification
        const [requesters] = await db.query(
            "SELECT full_name FROM users WHERE user_id = ?",
            [effectiveRequesterId]
        );
        const requesterName = requesters[0]?.full_name || "A student";

        // Create notification for owner
        await sendSafeNotification(
            db,
            owner_id,
            "New Item Request",
            `${requesterName} requested your item "${resource.title}".`,
            "request"
        );

        res.status(201).json({
            message: "Resource request sent successfully",
            request_id: result.insertId
        });
    } catch (error) {
        console.error("Create request error:", error);
        res.status(500).json({
            message: error.message
        });
    }
};

// Accept or reject a resource request
const updateRequestStatus = async (req, res) => {
    const connection = await db.getConnection();

    try {
        const { request_status, phone_number } = req.body;
        const { id } = req.params;

        if (!["Accepted", "Rejected", "Cancelled"].includes(request_status)) {
            return res.status(400).json({
                message: "Invalid request status"
            });
        }

        await connection.beginTransaction();

        // Get request details
        const [requests] = await connection.query(
            `SELECT rq.*, r.title AS resource_title, r.transaction_type, r.final_listing_price
             FROM requests rq
             JOIN resources r ON rq.resource_id = r.resource_id
             WHERE rq.request_id = ?`,
            [id]
        );

        if (requests.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: "Request not found" });
        }

        const request = requests[0];

        // Authorization checks
        if (req.user) {
            const currentUserId = Number(req.user.user_id);
            if (request_status === "Accepted" || request_status === "Rejected") {
                if (currentUserId !== Number(request.owner_id) && req.user.role !== "admin") {
                    await connection.rollback();
                    return res.status(403).json({ message: "Only the item owner can accept or reject requests." });
                }
            } else if (request_status === "Cancelled") {
                if (currentUserId !== Number(request.requester_id) && currentUserId !== Number(request.owner_id) && req.user.role !== "admin") {
                    await connection.rollback();
                    return res.status(403).json({ message: "Only the requester or owner can cancel this request." });
                }
            }
        }

        let result;
        if (request_status === "Accepted" && phone_number) {
            try {
                const [updateWithPhone] = await connection.query(
                    `UPDATE requests
                     SET request_status = ?,
                         seller_phone = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE request_id = ?`,
                    [request_status, phone_number.trim(), id]
                );
                result = updateWithPhone;

                // Also update user's profile phone
                try {
                    await connection.query("UPDATE users SET phone_number = ? WHERE user_id = ?", [phone_number.trim(), request.owner_id]);
                } catch (uErr) {}
            } catch (pColErr) {
                const [stdUpdate] = await connection.query(
                    `UPDATE requests
                     SET request_status = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE request_id = ?`,
                    [request_status, id]
                );
                result = stdUpdate;
            }
        } else {
            const [stdUpdate] = await connection.query(
                `UPDATE requests
                 SET request_status = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE request_id = ?`,
                [request_status, id]
            );
            result = stdUpdate;
        }

        if (result.affectedRows === 0) {
            await connection.rollback();
            return res.status(404).json({ message: "Unable to update request" });
        }

        let transaction_id = null;

        if (request_status === "Accepted") {
            // Mark resource as Requested
            await connection.query(
                `UPDATE resources SET status = 'Requested' WHERE resource_id = ?`,
                [request.resource_id]
            );

            // Automatically create or fetch transaction
            const [existingTx] = await connection.query(
                `SELECT transaction_id FROM transactions WHERE request_id = ?`,
                [id]
            );

            if (existingTx.length > 0) {
                transaction_id = existingTx[0].transaction_id;
                if (phone_number) {
                    try {
                        await connection.query("UPDATE transactions SET seller_phone = ? WHERE transaction_id = ?", [phone_number.trim(), transaction_id]);
                    } catch (txColErr) {}
                }
            } else {
                let txResult;
                const agreedTxPrice = request.proposed_price != null ? Number(request.proposed_price) : request.final_listing_price;
                try {
                    const [insWithPhone] = await connection.query(
                        `INSERT INTO transactions (
                            request_id,
                            resource_id,
                            owner_id,
                            receiver_id,
                            transaction_type,
                            agreed_price,
                            seller_phone
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            request.request_id,
                            request.resource_id,
                            request.owner_id,
                            request.requester_id,
                            request.transaction_type,
                            agreedTxPrice,
                            phone_number ? phone_number.trim() : null
                        ]
                    );
                    txResult = insWithPhone;
                } catch (insErr) {
                    const [insStd] = await connection.query(
                        `INSERT INTO transactions (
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
                            agreedTxPrice
                        ]
                    );
                    txResult = insStd;
                }
                transaction_id = txResult.insertId;
            }

            // Notify requester including phone number if provided
            const phoneNotice = phone_number ? ` Seller Contact Phone: ${phone_number.trim()} - You can Call or WhatsApp to coordinate.` : "";
            await sendSafeNotification(
                connection,
                request.requester_id,
                "Request Accepted! 📞 Contact Phone Shared",
                `Your request for "${request.resource_title}" was accepted!${phoneNotice} You can now coordinate handover at the campus meeting spot.`,
                "transaction"
            );
        } else if (request_status === "Rejected") {
            // Notify requester
            await sendSafeNotification(
                connection,
                request.requester_id,
                "Request Declined",
                `Your request for "${request.resource_title}" was declined by the owner.`,
                "request"
            );
        }

        await connection.commit();

        res.json({
            message: `Request ${request_status.toLowerCase()} successfully`,
            transaction_id
        });
    } catch (error) {
        await connection.rollback();
        console.error("Update request error:", error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

module.exports = {
    getRequests,
    getUserRequests,
    createRequest,
    updateRequestStatus
};
