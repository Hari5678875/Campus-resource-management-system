const db = require("../config/db");

// GET /api/sustainability/stats - Aggregated campus sustainability & circular reuse statistics
const getSustainabilityStats = async (req, res) => {
    try {
        // 1. Total registered campus students
        const [userRows] = await db.query("SELECT COUNT(*) AS total_students FROM users");
        const totalStudents = userRows[0].total_students || 0;

        // 2. Resource listings breakdown
        const [resRows] = await db.query(`
            SELECT
                COUNT(*) AS total_listings,
                SUM(CASE WHEN (status = 'Available' OR status IS NULL) AND (is_paused IS FALSE OR is_paused IS NULL) THEN 1 ELSE 0 END) AS active_listings,
                SUM(CASE WHEN is_paused = 1 THEN 1 ELSE 0 END) AS paused_listings,
                SUM(CASE WHEN verification_status = 'Campus Verified' THEN 1 ELSE 0 END) AS verified_listings,
                SUM(CASE WHEN verification_status IN ('Reverification Required', 'Re-upload Required (35 Days Expired)') OR (TIMESTAMPDIFF(DAY, COALESCE(placed_date, created_at), NOW()) >= 35 AND status = 'Available' AND (is_paused IS FALSE OR is_paused IS NULL)) THEN 1 ELSE 0 END) AS reverification_due,
                SUM(CASE WHEN transaction_type = 'Donate' THEN 1 ELSE 0 END) AS free_donations_listed
            FROM resources
        `);
        const resStats = resRows[0] || {};

        // 3. Completed exchanges and peer reuse transactions
        const [txRows] = await db.query(`
            SELECT
                COUNT(*) AS completed_exchanges,
                SUM(CASE WHEN transaction_type = 'Borrow' THEN 1 ELSE 0 END) AS borrowed_count,
                SUM(CASE WHEN transaction_type = 'Donate' THEN 1 ELSE 0 END) AS donated_count,
                SUM(CASE WHEN transaction_type = 'Sell' THEN 1 ELSE 0 END) AS sold_count
            FROM transactions
            WHERE transaction_status = 'Completed'
        `);
        const txStats = txRows[0] || {};

        // 4. Financial savings: (original retail price - transacted student price)
        const [savingsRows] = await db.query(`
            SELECT
                COALESCE(SUM(GREATEST(0, r.original_price - t.agreed_price)), 0) AS total_savings_inr
            FROM transactions t
            JOIN resources r ON t.resource_id = r.resource_id
            WHERE t.transaction_status = 'Completed'
              AND r.original_price IS NOT NULL
        `);
        const totalSavingsInr = Number(savingsRows[0].total_savings_inr || 0);

        // 5. Environmental metrics (transparently derived from completed physical reuses)
        const [catTxRows] = await db.query(`
            SELECT
                r.category,
                COUNT(*) AS count
            FROM transactions t
            JOIN resources r ON t.resource_id = r.resource_id
            WHERE t.transaction_status = 'Completed'
            GROUP BY r.category
        `);

        let booksCount = 0;
        let electronicsCount = 0;
        let labEquipmentCount = 0;
        let componentsCount = 0;

        for (const c of catTxRows) {
            if (c.category === "Books" || c.category === "Notes") booksCount += c.count;
            if (c.category === "Electronics") electronicsCount += c.count;
            if (c.category === "Lab Equipment") labEquipmentCount += c.count;
            if (c.category === "Components") componentsCount += c.count;
        }

        // Methodological coefficients based on Life Cycle Assessments (LCA):
        // Average academic textbook / notes binder: ~1.25 kg virgin paper & binding
        // Average consumer electronic gadget / dev board: ~0.85 kg e-waste diverted
        // Average lab kit / drafter: ~1.10 kg materials diverted
        const paperSavedKg = Number((booksCount * 1.25).toFixed(1));
        const ewasteDivertedKg = Number(((electronicsCount + componentsCount) * 0.85).toFixed(1));
        const labMaterialsSavedKg = Number((labEquipmentCount * 1.10).toFixed(1));
        const totalMassDivertedKg = Number((paperSavedKg + ewasteDivertedKg + labMaterialsSavedKg).toFixed(1));

        // CO2e prevention: ~2.8 kg CO2e saved per kg paper; ~18 kg CO2e per kg electronics
        const co2SavedKg = Number(((paperSavedKg * 2.8) + (ewasteDivertedKg * 18.0) + (labMaterialsSavedKg * 4.5)).toFixed(1));

        const verificationRate = resStats.active_listings > 0
            ? Math.round((resStats.verified_listings / resStats.active_listings) * 100)
            : 100;

        res.json({
            summary: {
                total_students: totalStudents,
                active_listings: Number(resStats.active_listings || 0),
                completed_exchanges: Number(txStats.completed_exchanges || 0),
                total_student_savings_inr: totalSavingsInr,
                verification_completion_rate_pct: Math.min(100, verificationRate)
            },
            reuse_breakdown: {
                peer_sales: Number(txStats.sold_count || 0),
                free_campus_donations: Number(txStats.donated_count || 0),
                semester_borrows: Number(txStats.borrowed_count || 0),
                free_donations_currently_available: Number(resStats.free_donations_listed || 0)
            },
            verification_health: {
                verified_active: Number(resStats.verified_listings || 0),
                reverification_due: Number(resStats.reverification_due || 0),
                paused_for_expiry: Number(resStats.paused_listings || 0)
            },
            environmental_impact: {
                total_waste_diverted_kg: totalMassDivertedKg,
                paper_waste_prevented_kg: paperSavedKg,
                ewaste_prevented_kg: ewasteDivertedKg,
                lab_hardware_saved_kg: labMaterialsSavedKg,
                co2_equivalent_prevented_kg: co2SavedKg,
                calculation_methodology: "Calculated from completed campus handovers using standard Life Cycle Assessment (LCA) material weights: 1.25 kg paper/textbook, 0.85 kg e-waste/electronic unit."
            }
        });
    } catch (error) {
        console.error("Sustainability stats error:", error);
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getSustainabilityStats
};
