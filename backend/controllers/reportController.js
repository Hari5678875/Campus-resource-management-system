const db = require("../config/db");

// Submit a new moderation report
const createReport = async (req, res) => {
    try {
        const {
            reporter_id,
            reported_user_id,
            resource_id,
            reason,
            description
        } = req.body;

        const effectiveReporterId = req.user ? req.user.user_id : Number(reporter_id);

        if (!effectiveReporterId || !reason) {
            return res.status(400).json({
                message: "Reporter identity and report reason are required"
            });
        }

        if (!reported_user_id && !resource_id) {
            return res.status(400).json({
                message: "Report must be related to a student or a resource"
            });
        }

        const [result] = await db.query(
            `INSERT INTO reports
             (reporter_id, reported_user_id, resource_id, reason, description, report_status)
             VALUES (?, ?, ?, ?, ?, 'Pending')`,
            [
                effectiveReporterId,
                reported_user_id || null,
                resource_id || null,
                reason.trim(),
                description ? description.trim() : null
            ]
        );

        // Audit log entry
        try {
            await db.query(
                `INSERT INTO audit_logs (user_id, action, target_type, target_id, details, ip_address)
                 VALUES (?, 'report_submitted', ?, ?, ?, ?)`,
                [
                    effectiveReporterId,
                    resource_id ? "resource" : "user",
                    resource_id || reported_user_id,
                    JSON.stringify({ reason }),
                    req.ip || "local"
                ]
            );
        } catch (e) {}

        res.status(201).json({
            message: "Report submitted to campus moderation team. Thank you for keeping our platform safe.",
            report_id: result.insertId
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get all reports (Admin / Moderation Dashboard)
const getAllReports = async (req, res) => {
    try {
        const [reports] = await db.query(`
            SELECT
                r.*,
                reporter.full_name AS reporter_name,
                reporter.email AS reporter_email,
                reported.full_name AS reported_user_name,
                resources.title AS resource_title
            FROM reports r
            JOIN users reporter ON r.reporter_id = reporter.user_id
            LEFT JOIN users reported ON r.reported_user_id = reported.user_id
            LEFT JOIN resources ON r.resource_id = resources.resource_id
            ORDER BY r.created_at DESC
        `);

        res.json(reports);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Update report status & optional listing suspension
const updateReportStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { report_status, admin_notes, suspend_listing } = req.body;

        const validStatuses = ["Pending", "Under Review", "Resolved", "Rejected"];
        if (!validStatuses.includes(report_status)) {
            return res.status(400).json({ message: "Invalid report status" });
        }

        const [reports] = await db.query("SELECT * FROM reports WHERE report_id = ?", [id]);
        if (reports.length === 0) {
            return res.status(404).json({ message: "Report not found" });
        }
        const report = reports[0];

        const resolvedAt = ["Resolved", "Rejected"].includes(report_status) ? new Date() : null;

        await db.query(`
            UPDATE reports
            SET report_status = ?,
                admin_notes = ?,
                resolved_at = ?
            WHERE report_id = ?
        `, [report_status, admin_notes || null, resolvedAt, id]);

        // If listing suspension requested upon resolving report
        if (suspend_listing && report.resource_id) {
            await db.query(`
                UPDATE resources
                SET is_paused = TRUE,
                    status = 'Unavailable',
                    pause_reason = 'reported_content'
                WHERE resource_id = ?
            `, [report.resource_id]);

            // Notify owner
            const [resRows] = await db.query("SELECT user_id, title FROM resources WHERE resource_id = ?", [report.resource_id]);
            if (resRows.length > 0) {
                await db.query(
                    `INSERT INTO notifications (user_id, title, message, type)
                     VALUES (?, ?, ?, 'moderation')`,
                    [
                        resRows[0].user_id,
                        `Listing Suspended for Moderation: ${resRows[0].title}`,
                        `Your listing has been paused following a campus community report: "${report.reason}". Please contact campus moderators.`
                    ]
                );
            }
        }

        res.json({ message: "Report status updated successfully" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    createReport,
    getAllReports,
    updateReportStatus
};
