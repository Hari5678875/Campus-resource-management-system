const db = require("../config/db");

// Safe notification helper
async function sendNotification(userId, title, message, type = "reverification") {
    try {
        await db.query(
            "INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)",
            [userId, title, message, type]
        );
    } catch (e) {
        console.warn("Scheduler notification insert note:", e.message);
    }
}

// Log audit trail
async function logAudit(action, targetId, details) {
    try {
        await db.query(
            "INSERT INTO audit_logs (action, target_type, target_id, details) VALUES (?, 'resource', ?, ?)",
            [action, targetId, JSON.stringify(details)]
        );
    } catch (e) {}
}

// Core Idempotent Reverification Lifecycle Job
async function runReverificationCheck() {
    try {
        const now = new Date();

        // 1. Fetch active listings that have an expiry date set
        const [activeResources] = await db.query(`
            SELECT
                resource_id,
                user_id,
                title,
                status,
                verification_status,
                last_verified_at,
                verification_expires_at,
                reverification_notified_day25,
                reverification_notified_day28,
                is_paused,
                pause_reason,
                TIMESTAMPDIFF(DAY, NOW(), verification_expires_at) AS days_left
            FROM resources
            WHERE verification_expires_at IS NOT NULL
              AND status != 'Exchanged'
              AND status != 'Donated'
        `);

        for (const r of activeResources) {
            const daysLeft = Number(r.days_left);

            // Milestone 1: Day 30 Reminder (5 days left of 35-day cycle)
            if (daysLeft <= 5 && daysLeft > 2 && !r.reverification_notified_day25) {
                await db.query(
                    "UPDATE resources SET reverification_notified_day25 = TRUE WHERE resource_id = ?",
                    [r.resource_id]
                );
                await sendNotification(
                    r.user_id,
                    `Marketplace Listing Reminder (5 Days Left): ${r.title}`,
                    `Your 35-day marketplace listing cycle for "${r.title}" expires in ${daysLeft} days. In 35 days items experience loss in price and quality, so prepare to re-upload if unsold.`
                );
                await logAudit("reverification_reminder_day30", r.resource_id, { daysLeft });
            }

            // Milestone 2: Day 33 Final Reminder (2 days left)
            if (daysLeft <= 2 && daysLeft > 0 && !r.reverification_notified_day28) {
                await db.query(
                    "UPDATE resources SET reverification_notified_day28 = TRUE WHERE resource_id = ?",
                    [r.resource_id]
                );
                await sendNotification(
                    r.user_id,
                    `Final Notice: 35-Day Listing Expiring in 48h for ${r.title}`,
                    `Your listing "${r.title}" reaches its 35-day cycle in ${daysLeft} day(s). Open your listing to re-assess condition and re-upload.`
                );
                await logAudit("reverification_reminder_day33", r.resource_id, { daysLeft });
            }

            // Milestone 3: Day 35 Expiry
            if (daysLeft <= 0 && daysLeft > -7 && r.verification_status !== "Re-upload Required (35 Days Expired)" && !r.is_paused) {
                await db.query(
                    "UPDATE resources SET verification_status = 'Re-upload Required (35 Days Expired)' WHERE resource_id = ?",
                    [r.resource_id]
                );
                await sendNotification(
                    r.user_id,
                    `35-Day Cycle Expired: Re-upload ${r.title}`,
                    `35 days have elapsed since listing placement. Natural loss in price and quality has occurred. Please re-upload your item with updated condition and price to refresh the listing.`
                );
                await logAudit("verification_expired_grace_started", r.resource_id, { daysLeft });
            }

            // Milestone 4: Day 42 Auto-Pause (7-day grace period after 35-day cycle ended)
            if (daysLeft <= -7 && !r.is_paused) {
                await db.query(`
                    UPDATE resources SET
                        is_paused = TRUE,
                        status = 'Unavailable',
                        pause_reason = 'verification_expired',
                        verification_status = 'Listing Paused'
                    WHERE resource_id = ?
                `, [r.resource_id]);

                await sendNotification(
                    r.user_id,
                    `Listing Paused: ${r.title}`,
                    `Verification 7-day grace period after the 35-day cycle expired without a renewal. "${r.title}" has been safely paused from the public marketplace. You can re-verify and resume it anytime from your dashboard.`
                );
                await logAudit("listing_auto_paused", r.resource_id, { daysLeft });
            }
        }
    } catch (err) {
        console.error("Reverification scheduler error:", err.message);
    }
}

// Start recurring background scheduler
function startReverificationScheduler(intervalMs = 60 * 60 * 1000) { // default 1 hour
    console.log("🕒 Starting Idempotent 35-Day Reverification Background Scheduler...");
    // Run immediately on boot
    runReverificationCheck();
    // Then every interval
    setInterval(runReverificationCheck, intervalMs);
}

module.exports = {
    startReverificationScheduler,
    runReverificationCheck
};
