const db = require("../config/db");

// Get all open wanted items
const getWantedItems = async (req, res) => {
    try {
        const { category } = req.query;
        let query = `
            SELECT w.*, u.full_name AS requester_name, u.college_name AS requester_college
            FROM wanted_items w
            JOIN users u ON w.user_id = u.user_id
            WHERE w.status = 'Open'
        `;
        const params = [];

        if (category && category !== "All") {
            query += " AND w.category = ?";
            params.push(category);
        }

        query += " ORDER BY w.created_at DESC";

        const [items] = await db.query(query, params);
        res.json(items);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Create a wanted item with optional budget & smart matching
const createWantedItem = async (req, res) => {
    try {
        const { user_id, title, description, category, budget } = req.body;
        const effectiveUserId = req.user ? req.user.user_id : Number(user_id);

        if (!effectiveUserId || !title || !category) {
            return res.status(400).json({
                message: "User ID, title, and category are required"
            });
        }

        const validCategories = [
            "Books",
            "Notes",
            "Electronics",
            "Lab Equipment",
            "Components",
            "Other"
        ];

        if (!validCategories.includes(category)) {
            return res.status(400).json({ message: "Invalid category" });
        }

        const budgetVal = budget != null && !isNaN(Number(budget)) ? Number(budget) : null;

        let result;
        try {
            const [resRows] = await db.query(
                `INSERT INTO wanted_items (user_id, title, description, category, budget, status)
                 VALUES (?, ?, ?, ?, ?, 'Open')`,
                [effectiveUserId, title.trim(), description ? description.trim() : null, category, budgetVal]
            );
            result = resRows;
        } catch (colErr) {
            const [fallbackRows] = await db.query(
                `INSERT INTO wanted_items (user_id, title, description, category, status)
                 VALUES (?, ?, ?, ?, 'Open')`,
                [effectiveUserId, title.trim(), description ? description.trim() : null, category]
            );
            result = fallbackRows;
        }

        // Smart instant search for existing matching resources in the marketplace
        let existingMatches = [];
        try {
            const [matches] = await db.query(`
                SELECT resource_id, title, final_listing_price, transaction_type
                FROM resources
                WHERE category = ?
                  AND (status = 'Available' OR status IS NULL)
                  AND (is_paused IS FALSE OR is_paused IS NULL)
                  AND user_id != ?
                ORDER BY created_at DESC
                LIMIT 5
            `, [category, effectiveUserId]);
            existingMatches = matches;

            // Notify user if existing matches are ready right now
            if (matches.length > 0) {
                await db.query(
                    `INSERT INTO notifications (user_id, title, message, type)
                     VALUES (?, ?, ?, 'wanted_match')`,
                    [
                        effectiveUserId,
                        `Good news: Found matching items on campus!`,
                        `There are currently ${matches.length} active listing(s) in "${category}" on the Marketplace matching your wishlist. Open the Marketplace to inspect them!`
                    ]
                );
            }
        } catch (mErr) {}

        res.status(201).json({
            message: "Wanted request posted to Campus Wishlist!",
            wanted_id: result.insertId,
            matching_resources: existingMatches
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Update wanted item status (Close / Fulfill)
const updateWantedItemStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const validStatuses = ["Open", "Fulfilled", "Cancelled"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: "Invalid status" });
        }

        const [items] = await db.query("SELECT user_id FROM wanted_items WHERE wanted_id = ?", [id]);
        if (items.length === 0) {
            return res.status(404).json({ message: "Wanted item not found" });
        }

        // Authorization check
        if (req.user && Number(req.user.user_id) !== Number(items[0].user_id) && req.user.role !== "admin") {
            return res.status(403).json({ message: "Unauthorized to update this wanted item." });
        }

        await db.query("UPDATE wanted_items SET status = ? WHERE wanted_id = ?", [status, id]);

        res.json({ message: `Wanted item marked as ${status}` });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Delete wanted item
const deleteWantedItem = async (req, res) => {
    try {
        const { id } = req.params;
        const [items] = await db.query("SELECT user_id FROM wanted_items WHERE wanted_id = ?", [id]);
        if (items.length === 0) return res.status(404).json({ message: "Wanted item not found" });

        if (req.user && Number(req.user.user_id) !== Number(items[0].user_id) && req.user.role !== "admin") {
            return res.status(403).json({ message: "Unauthorized to delete this wanted item." });
        }

        await db.query("DELETE FROM wanted_items WHERE wanted_id = ?", [id]);
        res.json({ message: "Wanted item removed successfully" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getWantedItems,
    createWantedItem,
    updateWantedItemStatus,
    deleteWantedItem
};
