const db = require("../config/db");
const cloudinary = require("../config/cloudinary");

// Calculate recommended price based on transparent category depreciation and condition factors
const calculateRecommendedPrice = (resource) => {
    const {
        original_price,
        item_age_months,
        category,
        working_condition,
        physical_condition
    } = resource;

    if (original_price == null || Number(original_price) <= 0) {
        return null;
    }

    const priceRates = {
        Books: 0.15,
        Notes: 0.10,
        Electronics: 0.20,
        "Lab Equipment": 0.15,
        Components: 0.20,
        Other: 0.15
    };

    const yearlyDepreciation = priceRates[category] ?? 0.15;
    const ageInYears = Math.max(0, Number(item_age_months) || 0) / 12;

    let estimatedPrice =
        Number(original_price) *
        Math.pow(1 - yearlyDepreciation, ageInYears);

    const workingRates = {
        "Fully Working": 1.0,
        "Minor Issue": 0.80,
        "Not Working": 0.40
    };

    estimatedPrice *= workingRates[working_condition] ?? 1.0;

    const physicalRates = {
        Excellent: 1.05,
        Good: 1.0,
        Average: 0.90,
        Poor: 0.75
    };

    estimatedPrice *= physicalRates[physical_condition] ?? 1.0;

    estimatedPrice = Math.min(
        estimatedPrice,
        Number(original_price)
    );

    return Math.max(0, Math.round(estimatedPrice));
};

// Helper: parse borrow days from numeric days or duration label (e.g. "7 Days (1 Week)")
const parseBorrowDays = (borrowDays, borrowDuration) => {
    const num = Number(borrowDays);
    if (Number.isFinite(num) && num >= 1) {
        return Math.round(num);
    }
    const text = String(borrowDuration || "").toLowerCase();
    const match = text.match(/(\d+)\s*day/);
    if (match) return Math.max(1, Number(match[1]));
    if (text.includes("semester")) return 90;
    if (text.includes("month")) return 30;
    if (text.includes("2 week")) return 14;
    if (text.includes("week")) return 7;
    return 14;
};

// Calculate fair Borrow rental fee based on original price and number of days
// Benchmark: ₹1,500 original price for 7 days (1 week) = ₹200 (rate = 2/15 per week = 2/105 per day)
const calculateBorrowPrice = ({
    original_price,
    borrow_days,
    borrow_duration,
    working_condition,
    physical_condition
}) => {
    const orig = Number(original_price);
    if (!orig || orig <= 0) {
        return null;
    }

    const days = parseBorrowDays(borrow_days, borrow_duration);
    const weeklyRate = 2 / 15; // 13.333% per 7 days -> 1500 * (2/15) = 200
    let fee = orig * weeklyRate * (days / 7);

    const workingRates = {
        "Fully Working": 1.0,
        "Minor Issue": 0.80,
        "Not Working": 0.40
    };
    fee *= workingRates[working_condition] ?? 1.0;

    const physicalRates = {
        Excellent: 1.0,
        Good: 1.0,
        Average: 0.90,
        Poor: 0.75
    };
    fee *= physicalRates[physical_condition] ?? 1.0;

    // Cap total borrow fee at 75% of original purchase price
    fee = Math.min(fee, orig * 0.75);

    return Math.max(0, Math.round(fee));
};

// GET /api/resources - Privacy-preserving public marketplace resources
const getResources = async (req, res) => {
    try {
        const {
            category,
            transaction_type,
            status,
            search,
            verified_only,
            min_price,
            max_price,
            sort_by
        } = req.query;

        let query = `
            SELECT
                r.resource_id,
                r.user_id,
                r.title,
                r.description,
                r.category,
                r.transaction_type,
                r.original_price,
                r.item_age_months,
                r.working_condition,
                r.physical_condition,
                r.seller_expected_price,
                r.ai_recommended_price,
                r.final_listing_price,
                r.original_listing_price,
                r.price_decay_applied,
                r.decay_discount_pct,
                r.pickup_location,
                r.meeting_time_window,
                r.borrow_duration,
                r.borrow_days,
                r.borrow_deposit,
                r.status,
                r.verification_status,
                r.last_verified_at,
                r.verification_expires_at,
                r.is_paused,
                r.pause_reason,
                r.created_at,
                r.placed_date,
                u.full_name AS owner_name,
                u.college_name AS owner_college,
                TIMESTAMPDIFF(DAY, COALESCE(r.placed_date, r.created_at), NOW()) AS days_listed,
                (SELECT COUNT(*) FROM requests req WHERE req.resource_id = r.resource_id) AS requests_count
            FROM resources r
            JOIN users u ON r.user_id = u.user_id
            WHERE 1=1
        `;

        const params = [];

        if (category && category !== "All") {
            query += " AND r.category = ?";
            params.push(category);
        }

        if (transaction_type && transaction_type !== "All") {
            query += " AND r.transaction_type = ?";
            params.push(transaction_type);
        }

        if (status && status !== "All") {
            if (status === "Available") {
                query += " AND (r.status = 'Available' OR r.status IS NULL) AND (r.is_paused IS FALSE OR r.is_paused IS NULL)";
            } else if (status === "Exchanged") {
                query += " AND (r.status = 'Exchanged' OR r.status = 'Donated' OR r.status = 'Borrowed')";
            } else {
                query += " AND r.status = ?";
                params.push(status);
            }
        }

        if (verified_only === "true" || verified_only === true) {
            query += " AND r.verification_status = 'Campus Verified'";
        }

        if (min_price && !isNaN(Number(min_price))) {
            query += " AND r.final_listing_price >= ?";
            params.push(Number(min_price));
        }

        if (max_price && !isNaN(Number(max_price))) {
            query += " AND r.final_listing_price <= ?";
            params.push(Number(max_price));
        }

        if (search && search.trim()) {
            query += " AND (r.title LIKE ? OR r.description LIKE ? OR r.category LIKE ?)";
            const s = `%${search.trim()}%`;
            params.push(s, s, s);
        }

        // Sorting
        if (sort_by === "price_asc") {
            query += " ORDER BY r.final_listing_price ASC";
        } else if (sort_by === "price_desc") {
            query += " ORDER BY r.final_listing_price DESC";
        } else {
            query += " ORDER BY r.created_at DESC";
        }

        const [resources] = await db.query(query, params);

        if (!resources || resources.length === 0) {
            return res.json([]);
        }

        // Fetch media items
        let mediaMap = {};
        try {
            const [mediaRows] = await db.query(`
                SELECT
                    media_id,
                    resource_id,
                    media_type,
                    media_url,
                    verification_status
                FROM resource_media
                WHERE verification_status IN ('Verified', 'Pending')
            `);

            for (const m of mediaRows) {
                if (!mediaMap[m.resource_id]) {
                    mediaMap[m.resource_id] = [];
                }
                mediaMap[m.resource_id].push(m);
            }
        } catch (mErr) {
            console.warn("Media query note:", mErr.message);
        }

        const enriched = resources.map(r => {
            const daysListed = Math.max(0, Number(r.days_listed) || 0);
            const requestsCount = Number(r.requests_count) || 0;
            const monthsPassed = Math.floor(daysListed / 30);
            const effectiveAgeMonths = Math.max(0, Number(r.item_age_months) || 0) + monthsPassed;
            const isExpired35 = daysListed >= 35 && r.status === "Available";
            const isStale = (daysListed >= 30 || isExpired35) && requestsCount === 0 && r.status === "Available";

            // Dynamic fair value considering aging
            const dynamicAiPrice = r.transaction_type === "Sell" && r.original_price
                ? calculateRecommendedPrice({
                    ...r,
                    item_age_months: effectiveAgeMonths
                })
                : r.ai_recommended_price;

            // Stale clearance markdown calculation (15% for 30d, 25% for 60d, 35% for 90d+)
            let suggestedDecayedPrice = Number(r.final_listing_price) || dynamicAiPrice || 0;
            let clearanceDiscountPct = 0;
            if (isStale && r.transaction_type === "Sell") {
                clearanceDiscountPct = Math.min(35, 15 + Math.max(0, monthsPassed - 1) * 10);
                const baseToDiscount = Number(r.original_listing_price) || Number(r.final_listing_price) || dynamicAiPrice || 0;
                suggestedDecayedPrice = Math.max(0, Math.round(baseToDiscount * (1 - clearanceDiscountPct / 100)));
            }

            // Expiry days calculation based on 35-day cycle
            let daysUntilExpiry = null;
            if (r.verification_expires_at) {
                const diffTime = new Date(r.verification_expires_at).getTime() - Date.now();
                daysUntilExpiry = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            } else {
                daysUntilExpiry = Math.max(0, 35 - daysListed);
            }

            const currentVerificationStatus = isExpired35
                ? "35-Day Cycle Over (Re-upload Due)"
                : (r.verification_status || (r.is_geotagged ? "Campus Verified" : "Verification Pending"));
            const reverifyDue = daysListed >= 35 && r.status === "Available";

            return {
                resource_id: r.resource_id,
                user_id: r.user_id,
                title: r.title,
                description: r.description,
                category: r.category,
                transaction_type: r.transaction_type,
                original_price: r.original_price,
                item_age_months: r.item_age_months,
                effective_age_months: effectiveAgeMonths,
                working_condition: r.working_condition,
                physical_condition: r.physical_condition,
                seller_expected_price: r.seller_expected_price,
                ai_recommended_price: r.ai_recommended_price,
                final_listing_price: r.final_listing_price,
                original_listing_price: r.original_listing_price,
                price_decay_applied: Boolean(r.price_decay_applied),
                decay_discount_pct: r.decay_discount_pct || 0,
                suggested_decayed_price: suggestedDecayedPrice,
                clearance_discount_pct: clearanceDiscountPct,
                is_stale: isStale,
                is_expired_35: isExpired35,
                placed_date: r.placed_date || r.created_at,
                pickup_location: r.pickup_location || "Near Central Library (Main Entrance)",
                meeting_time_window: r.meeting_time_window,
                borrow_duration: r.borrow_duration || "14 Days (2 Weeks)",
                borrow_days: parseBorrowDays(r.borrow_days, r.borrow_duration),
                borrow_deposit: Number(r.borrow_deposit) || 0,
                status: r.status,
                verification_status: currentVerificationStatus,
                last_verified_at: r.last_verified_at || r.created_at,
                verification_expires_at: r.verification_expires_at,
                days_until_expiry: daysUntilExpiry,
                is_paused: Boolean(r.is_paused),
                pause_reason: r.pause_reason,
                condition_reverify_due: reverifyDue,
                created_at: r.created_at,
                owner_name: r.owner_name,
                owner_college: r.owner_college,
                days_listed: daysListed,
                requests_count: requestsCount,
                media: mediaMap[r.resource_id] || []
                // NOTE: geotag_latitude and geotag_longitude are omitted to protect student privacy
            };
        });

        res.json(enriched);
    } catch (error) {
        console.error("Get resources error:", error);
        res.status(500).json({ message: error.message });
    }
};

// GET /api/resources/:id - Get single resource by ID (Privacy-preserving)
const getResourceById = async (req, res) => {
    try {
        const { id } = req.params;

        const [resources] = await db.query(`
            SELECT
                r.*,
                u.full_name AS owner_name,
                u.college_name AS owner_college,
                TIMESTAMPDIFF(DAY, COALESCE(r.placed_date, r.created_at), NOW()) AS days_listed
            FROM resources r
            JOIN users u ON r.user_id = u.user_id
            WHERE r.resource_id = ?
        `, [id]);

        if (resources.length === 0) {
            return res.status(404).json({ message: "Resource not found" });
        }

        const r = resources[0];

        let mediaRows = [];
        try {
            const [mRows] = await db.query(`
                SELECT media_id, media_type, media_url, verification_status
                FROM resource_media
                WHERE resource_id = ? AND verification_status IN ('Verified', 'Pending')
            `, [id]);
            mediaRows = mRows;
        } catch (mErr) {}

        // Remove exact coordinates from public response
        const { geotag_latitude, geotag_longitude, ...safeResource } = r;

        let daysUntilExpiry = null;
        if (safeResource.verification_expires_at) {
            const diffTime = new Date(safeResource.verification_expires_at).getTime() - Date.now();
            daysUntilExpiry = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }

        res.json({
            ...safeResource,
            days_until_expiry: daysUntilExpiry,
            media: mediaRows
        });
    } catch (error) {
        console.error("Get resource error:", error);
        res.status(500).json({ message: error.message });
    }
};

// GET /api/resources/user/:userId - Get resources listed by a specific student
const getUserResources = async (req, res) => {
    try {
        const { userId } = req.params;

        const [resources] = await db.query(`
            SELECT
                r.*,
                u.full_name AS owner_name,
                TIMESTAMPDIFF(DAY, COALESCE(r.placed_date, r.created_at), NOW()) AS days_listed,
                (SELECT COUNT(*) FROM requests req WHERE req.resource_id = r.resource_id) AS requests_count
            FROM resources r
            JOIN users u ON r.user_id = u.user_id
            WHERE r.user_id = ?
            ORDER BY r.created_at DESC
        `, [userId]);

        if (!resources || resources.length === 0) {
            return res.json([]);
        }

        let mediaMap = {};
        try {
            const [mediaRows] = await db.query(`
                SELECT media_id, resource_id, media_type, media_url, verification_status
                FROM resource_media
                WHERE resource_id IN (?)
            `, [resources.map(r => r.resource_id)]);

            for (const m of mediaRows) {
                if (!mediaMap[m.resource_id]) mediaMap[m.resource_id] = [];
                mediaMap[m.resource_id].push(m);
            }
        } catch (mErr) {}

        const sanitized = resources.map(r => {
            const { geotag_latitude, geotag_longitude, ...safe } = r;
            return {
                ...safe,
                media: mediaMap[r.resource_id] || []
            };
        });

        res.json(sanitized);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// GET /api/resources/verification-challenge - Anti-replay fresh photo challenge session
const getVerificationChallenge = (req, res) => {
    const randomCode = `CMP-${Math.floor(1000 + Math.random() * 9000)}`;
    res.json({
        challenge_code: randomCode,
        server_timestamp: new Date().toISOString(),
        instructions: "Write this challenge code on a slip of paper next to the item in your camera frame to verify fresh live capture."
    });
};

// POST /api/resources/ai-price-predict - Transparent valuation engine benchmarked with campus transactions
const predictAIPrice = async (req, res) => {
    try {
        const {
            original_price,
            item_age_months,
            category,
            transaction_type,
            borrow_days,
            borrow_duration,
            working_condition,
            physical_condition,
            has_media,
            media_type
        } = req.body;

        const origPrice = Number(original_price);
        if (!origPrice || origPrice <= 0) {
            return res.status(400).json({
                message: "Please enter a valid original purchase price for valuation."
            });
        }

        if (transaction_type === "Borrow") {
            const days = parseBorrowDays(borrow_days, borrow_duration);
            const workFactor = ({ "Fully Working": 1.0, "Minor Issue": 0.80, "Not Working": 0.40 })[working_condition] ?? 1.0;
            const physFactor = ({ Excellent: 1.0, Good: 1.0, Average: 0.90, Poor: 0.75 })[physical_condition] ?? 1.0;
            const borrowFee = calculateBorrowPrice({
                original_price: origPrice,
                borrow_days: days,
                borrow_duration,
                working_condition,
                physical_condition
            });
            const weeklyFee = calculateBorrowPrice({
                original_price: origPrice,
                borrow_days: 7,
                working_condition,
                physical_condition
            });
            const perDayFee = Number((borrowFee / days).toFixed(2));
            const minFair = Math.max(0, Math.round(borrowFee * 0.92));
            const maxFair = Math.min(Math.round(origPrice * 0.75), Math.round(borrowFee * 1.08));

            return res.json({
                transaction_type: "Borrow",
                recommended_price: borrowFee,
                weekly_price: weeklyFee,
                per_day_price: perDayFee,
                borrow_days: days,
                fair_range_min: minFair,
                fair_range_max: maxFair,
                confidence_score: has_media ? 95 : 88,
                methodology: "Day-based campus rental pricing: ~13.33% of original price per 7 days (₹200/week per ₹1,500), adjusted for condition and capped at 75% of retail.",
                breakdown: {
                    original_price: origPrice,
                    borrow_days: days,
                    weekly_rate_pct: "13.33%/week",
                    daily_rate_inr: `₹${perDayFee}/day`,
                    weekly_rate_inr: `₹${weeklyFee}/week`,
                    working_multiplier: `${Math.round(workFactor * 100)}%`,
                    physical_multiplier: `${Math.round(physFactor * 100)}%`,
                    estimated_discount_for_buyer: `${Math.round(((origPrice - borrowFee) / origPrice) * 100)}% saved vs buying`
                }
            });
        }

        const priceRates = {
            Books: 0.15,
            Notes: 0.10,
            Electronics: 0.20,
            "Lab Equipment": 0.15,
            Components: 0.20,
            Other: 0.15
        };

        const yearlyDep = priceRates[category] ?? 0.15;
        const ageYears = Math.max(0, Number(item_age_months) || 0) / 12;

        let baseDepreciated = origPrice * Math.pow(1 - yearlyDep, ageYears);

        const workingRates = {
            "Fully Working": 1.0,
            "Minor Issue": 0.80,
            "Not Working": 0.40
        };
        const workFactor = workingRates[working_condition] ?? 1.0;
        let priceAfterWork = baseDepreciated * workFactor;

        const physicalRates = {
            Excellent: 1.05,
            Good: 1.0,
            Average: 0.90,
            Poor: 0.75
        };
        const physFactor = physicalRates[physical_condition] ?? 1.0;
        let finalEst = Math.min(origPrice, Math.max(0, Math.round(priceAfterWork * physFactor)));

        // Real campus transaction benchmark
        let completedAvg = null;
        let completedCount = 0;
        try {
            const [completedRows] = await db.query(`
                SELECT AVG(t.agreed_price) AS avg_price, COUNT(*) AS count
                FROM transactions t
                JOIN resources r ON t.resource_id = r.resource_id
                WHERE r.category = ? AND t.transaction_status = 'Completed'
            `, [category]);
            if (completedRows.length > 0 && completedRows[0].count > 0) {
                completedAvg = Math.round(Number(completedRows[0].avg_price));
                completedCount = Number(completedRows[0].count);
            }
        } catch (benchmarkErr) {}

        const minFair = Math.max(0, Math.round(finalEst * 0.92));
        const maxFair = Math.round(finalEst * 1.08);

        let dataConfidence = 85;
        if (has_media) dataConfidence += 8;
        if (completedCount >= 3) dataConfidence += 5;

        res.json({
            recommended_price: finalEst,
            fair_range_min: minFair,
            fair_range_max: maxFair,
            confidence_score: Math.min(99, dataConfidence),
            methodology: "Standard category depreciation benchmarked with physical & working condition multipliers.",
            campus_transaction_benchmark: completedCount > 0 ? {
                average_completed_price: completedAvg,
                completed_transactions_analyzed: completedCount
            } : null,
            breakdown: {
                original_price: origPrice,
                yearly_depreciation_rate: `${Math.round(yearlyDep * 100)}%/year`,
                age_factor_months: Number(item_age_months) || 0,
                working_multiplier: `${Math.round(workFactor * 100)}%`,
                physical_multiplier: `${Math.round(physFactor * 100)}%`,
                estimated_discount_for_buyer: `${Math.round(((origPrice - finalEst) / origPrice) * 100)}% off retail`
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources - Create resource with private GPS storage & verification
const createResource = async (req, res) => {
    try {
        const {
            user_id,
            title,
            description,
            category,
            transaction_type,
            original_price,
            item_age_months,
            working_condition,
            physical_condition,
            seller_expected_price,
            final_listing_price,
            ai_recommended_price,
            ai_price_status,
            pickup_location,
            meeting_time_window,
            placed_date,
            borrow_duration,
            borrow_days,
            borrow_deposit,
            geotag_latitude,
            geotag_longitude,
            gps_accuracy_meters,
            device_timestamp,
            phone_number,
            media
        } = req.body;

        // Determine authenticated user
        const validUserId = req.user ? req.user.user_id : (Number(user_id) || 1);

        if (!title || !category || !transaction_type) {
            return res.status(400).json({ message: "Please provide title, category, and transaction type." });
        }

        if (phone_number && validUserId) {
            try {
                await db.query("UPDATE users SET phone_number = ? WHERE user_id = ?", [phone_number.trim(), validUserId]);
            } catch (phoneErr) {}
        }

        const safeBorrowDays = transaction_type === "Borrow"
            ? parseBorrowDays(borrow_days, borrow_duration)
            : null;
        const safeBorrowDuration = transaction_type === "Borrow"
            ? (borrow_duration || `${safeBorrowDays} Days`)
            : null;
        const safeBorrowDeposit = Number(borrow_deposit) || 0;

        const calculatedAI = transaction_type === "Sell"
            ? calculateRecommendedPrice({ original_price, item_age_months, category, working_condition, physical_condition })
            : (transaction_type === "Borrow"
                ? calculateBorrowPrice({ original_price, borrow_days: safeBorrowDays, borrow_duration: safeBorrowDuration, working_condition, physical_condition })
                : null);

        const effectiveAiPrice = ai_recommended_price ?? calculatedAI;
        const finalPriceNum = transaction_type === "Donate"
            ? 0
            : (final_listing_price != null && final_listing_price !== ""
                ? Number(final_listing_price)
                : (seller_expected_price ?? effectiveAiPrice ?? 0));

        const safePickupLocation = pickup_location || "Near Central Library (Main Entrance)";
        const safeMeetingWindow = meeting_time_window || "10:00 AM - 12:00 PM (College Timings)";
        const placedDateVal = placed_date ? new Date(placed_date) : new Date();

        // GPS Validation (Privacy-Preserving)
        const rawLat = parseFloat(geotag_latitude);
        const rawLon = parseFloat(geotag_longitude);
        const rawAccuracy = parseFloat(gps_accuracy_meters);

        const isValidLat = !isNaN(rawLat) && rawLat >= -90 && rawLat <= 90;
        const isValidLon = !isNaN(rawLon) && rawLon >= -180 && rawLon <= 180;
        const isValidAccuracy = !isNaN(rawAccuracy) && rawAccuracy > 0 && rawAccuracy <= 500;

        const hasValidGps = isValidLat && isValidLon;
        const verificationStatus = hasValidGps ? "Campus Verified" : "Verification Pending";

        // Insert resource record (Coordinates intentionally NOT stored in public resources table)
        const [result] = await db.query(
            `INSERT INTO resources (
                user_id, title, description, category,
                transaction_type, original_price,
                item_age_months, working_condition,
                physical_condition, seller_expected_price,
                ai_recommended_price, final_listing_price,
                original_listing_price, ai_price_status,
                pickup_location, meeting_time_window,
                borrow_duration, borrow_days, borrow_deposit,
                placed_date, created_at,
                status, verification_status,
                last_verified_at, verification_expires_at,
                is_geotagged
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?, ?, DATE_ADD(?, INTERVAL 35 DAY), ?)`,
            [
                validUserId,
                title.trim(),
                description ? description.trim() : null,
                category,
                transaction_type,
                original_price != null && original_price !== "" ? Number(original_price) : null,
                item_age_months != null && item_age_months !== "" ? Number(item_age_months) : null,
                working_condition || "Fully Working",
                physical_condition || "Good",
                seller_expected_price != null && seller_expected_price !== "" ? Number(seller_expected_price) : null,
                effectiveAiPrice,
                finalPriceNum,
                finalPriceNum, // initial original_listing_price
                ai_price_status || "Accepted",
                safePickupLocation,
                safeMeetingWindow,
                safeBorrowDuration,
                safeBorrowDays,
                safeBorrowDeposit,
                placedDateVal,
                placedDateVal,
                verificationStatus,
                placedDateVal,
                placedDateVal,
                hasValidGps ? 1 : 0
            ]
        );

        const resourceId = result.insertId;

        // If valid GPS captured, store in PRIVATE table
        if (hasValidGps) {
            try {
                const clientIp = req.ip || req.connection.remoteAddress || "local";
                await db.query(
                    `INSERT INTO private_location_records
                    (resource_id, user_id, latitude, longitude, accuracy_meters, device_timestamp, server_timestamp, ip_address)
                    VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)`,
                    [
                        resourceId,
                        validUserId,
                        rawLat,
                        rawLon,
                        isValidAccuracy ? rawAccuracy : null,
                        device_timestamp ? new Date(device_timestamp) : new Date(),
                        clientIp
                    ]
                );

                // Initial verification history entry
                await db.query(
                    `INSERT INTO verification_history
                    (resource_id, user_id, verification_status, verified_at, expires_at, verification_notes)
                    VALUES (?, ?, 'Campus Verified', ?, DATE_ADD(?, INTERVAL 35 DAY), 'Initial 35-day listing verification completed.')`,
                    [resourceId, validUserId, placedDateVal, placedDateVal]
                );
            } catch (gpsErr) {
                console.warn("Private location storage warning:", gpsErr.message);
            }
        }

        // Attach media items
        if (Array.isArray(media) && media.length > 0) {
            for (const item of media) {
                if (item && item.media_url) {
                    try {
                        let finalUrl = item.media_url;
                        let pubId = item.storage_public_id || "direct";

                        if (
                            finalUrl.startsWith("data:") &&
                            process.env.CLOUDINARY_API_KEY &&
                            process.env.CLOUDINARY_API_KEY !== "dummy"
                        ) {
                            try {
                                const isVideo = (item.media_type || "Photo") === "Video";
                                const cloudRes = await cloudinary.uploader.upload(finalUrl, {
                                    folder: "campus-resource-sharing",
                                    resource_type: isVideo ? "video" : "image"
                                });
                                if (cloudRes?.secure_url) {
                                    finalUrl = cloudRes.secure_url;
                                    pubId = cloudRes.public_id;
                                }
                            } catch (cErr) {}
                        }

                        await db.query(
                            `INSERT INTO resource_media
                            (resource_id, media_type, media_url, storage_public_id, captured_at, uploaded_at, verification_status)
                            VALUES (?, ?, ?, ?, NOW(), NOW(), 'Verified')`,
                            [resourceId, item.media_type || "Photo", finalUrl, pubId]
                        );
                    } catch (mErr) {}
                }
            }
        }

        // Check wanted board matches and notify students
        try {
            const [wantedMatches] = await db.query(
                "SELECT wanted_id, user_id, title FROM wanted_items WHERE category = ? AND status = 'Open' AND user_id != ?",
                [category, validUserId]
            );
            for (const w of wantedMatches) {
                await db.query(
                    `INSERT INTO notifications (user_id, title, message, type)
                    VALUES (?, ?, ?, 'wanted_match')`,
                    [
                        w.user_id,
                        `Match for your wishlist item: ${w.title}`,
                        `A student just listed "${title.trim()}" in ${category}. Check the marketplace to request it!`
                    ]
                );
            }
        } catch (wErr) {}

        res.status(201).json({
            message: "Resource listed successfully!",
            resource_id: resourceId,
            verification_status: verificationStatus,
            final_listing_price: finalPriceNum
        });
    } catch (error) {
        console.error("Create resource error:", error);
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources/:id/reverify-condition - Full 35-day reverification with challenge & private GPS
const reverifyCondition = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            physical_condition,
            working_condition,
            challenge_code,
            media_url,
            photo,
            geotag_latitude,
            latitude,
            geotag_longitude,
            longitude,
            gps_accuracy_meters,
            accuracy,
            device_timestamp
        } = req.body;

        const effectiveMediaUrl = media_url || photo || null;
        const effectiveLat = geotag_latitude ?? latitude;
        const effectiveLon = geotag_longitude ?? longitude;
        const effectiveAccuracy = gps_accuracy_meters ?? accuracy;

        const [rows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: "Resource not found" });
        }
        const r = rows[0];

        // Authorization: only the owner can re-verify
        if (req.user && Number(req.user.user_id) !== Number(r.user_id)) {
            return res.status(403).json({ message: "You are not authorized to re-verify this resource." });
        }

        const newPhys = physical_condition || r.physical_condition || "Good";
        const newWork = working_condition || r.working_condition || "Fully Working";

        // Effective age
        const [diffRows] = await db.query("SELECT TIMESTAMPDIFF(DAY, created_at, NOW()) AS days FROM resources WHERE resource_id = ?", [id]);
        const daysListed = diffRows[0]?.days || 0;
        const monthsPassed = Math.floor(daysListed / 30);
        const effectiveAge = Math.max(0, Number(r.item_age_months) || 0) + monthsPassed;

        const newAiPrice = r.transaction_type === "Sell" && r.original_price
            ? calculateRecommendedPrice({
                original_price: r.original_price,
                item_age_months: effectiveAge,
                category: r.category,
                working_condition: newWork,
                physical_condition: newPhys
            })
            : (r.transaction_type === "Borrow" && r.original_price
                ? calculateBorrowPrice({
                    original_price: r.original_price,
                    borrow_days: r.borrow_days,
                    borrow_duration: r.borrow_duration,
                    working_condition: newWork,
                    physical_condition: newPhys
                })
                : r.ai_recommended_price);

        const updatedFinalPrice = r.transaction_type === "Donate" ? 0 : (newAiPrice ?? r.final_listing_price);

        // GPS validation for reverification
        const rawLat = parseFloat(effectiveLat);
        const rawLon = parseFloat(effectiveLon);
        const isValidGps = !isNaN(rawLat) && !isNaN(rawLon) && rawLat >= -90 && rawLat <= 90 && rawLon >= -180 && rawLon <= 180;

        if (isValidGps) {
            try {
                const clientIp = req.ip || req.connection.remoteAddress || "local";
                await db.query(
                    `INSERT INTO private_location_records
                    (resource_id, user_id, latitude, longitude, accuracy_meters, device_timestamp, server_timestamp, ip_address)
                    VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)`,
                    [
                        id,
                        r.user_id,
                        rawLat,
                        rawLon,
                        parseFloat(effectiveAccuracy) || null,
                        device_timestamp ? new Date(device_timestamp) : new Date(),
                        clientIp
                    ]
                );
            } catch (gpsErr) {}
        }

        // Unpause listing if it was paused due to verification expiry
        const wasPausedForExpiry = Boolean(r.is_paused && r.pause_reason === "verification_expired");
        const nextStatus = wasPausedForExpiry ? "Available" : r.status;

        await db.query(`
            UPDATE resources SET
                physical_condition = ?,
                working_condition = ?,
                ai_recommended_price = ?,
                final_listing_price = ?,
                item_age_months = ?,
                last_verified_at = NOW(),
                verification_expires_at = DATE_ADD(NOW(), INTERVAL 35 DAY),
                verification_status = 'Campus Verified',
                reverification_notified_day25 = FALSE,
                reverification_notified_day28 = FALSE,
                is_paused = FALSE,
                pause_reason = NULL,
                status = ?
            WHERE resource_id = ?
        `, [newPhys, newWork, newAiPrice, updatedFinalPrice, effectiveAge, nextStatus, id]);

        // Verification history record
        await db.query(`
            INSERT INTO verification_history
            (resource_id, user_id, verification_status, verified_at, expires_at, challenge_code, verification_notes)
            VALUES (?, ?, 'Campus Verified', NOW(), DATE_ADD(NOW(), INTERVAL 35 DAY), ?, '35-day renewal completed with fresh condition check.')
        `, [id, r.user_id, challenge_code || null]);

        // Attach fresh media proof if provided
        if (effectiveMediaUrl) {
            try {
                await db.query(`
                    INSERT INTO resource_media
                    (resource_id, media_type, media_url, verification_status, captured_at, uploaded_at)
                    VALUES (?, 'Photo', ?, 'Verified', NOW(), NOW())
                `, [id, effectiveMediaUrl]);
            } catch (mErr) {}
        }

        // Notification
        try {
            await db.query(`
                INSERT INTO notifications (user_id, title, message, type)
                VALUES (?, ?, ?, 'reverification')
            `, [
                r.user_id,
                `Campus Verified Restored: ${r.title}`,
                `Your item has been successfully re-verified for another 35 days. Quality set to ${newPhys} / ${newWork}, dynamic price updated to ₹${updatedFinalPrice}.`
            ]);
        } catch (nErr) {}

        res.json({
            message: "Listing successfully re-verified and renewed for 35 days!",
            verification_status: "Campus Verified",
            physical_condition: newPhys,
            working_condition: newWork,
            ai_recommended_price: newAiPrice,
            final_listing_price: updatedFinalPrice,
            expires_at: new Date(Date.now() + 35 * 24 * 60 * 60 * 1000).toISOString(),
            is_paused: false
        });
    } catch (error) {
        console.error("Reverify error:", error);
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources/:id/apply-price-decay - Apply 30-day dynamic clearance markdown
const applyPriceDecay = async (req, res) => {
    try {
        const { id } = req.params;
        const { new_price, discount_pct } = req.body;

        const [rows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (rows.length === 0) return res.status(404).json({ message: "Resource not found" });
        const r = rows[0];

        const previousPrice = Number(r.original_listing_price) || Number(r.final_listing_price) || 0;
        const finalPrice = new_price !== undefined ? Math.max(0, Number(new_price)) : Math.round(previousPrice * 0.85);
        const discountPct = discount_pct !== undefined ? Number(discount_pct) : 15;

        await db.query(`
            UPDATE resources SET
                original_listing_price = COALESCE(original_listing_price, ?),
                final_listing_price = ?,
                price_decay_applied = TRUE,
                decay_discount_pct = ?
            WHERE resource_id = ?
        `, [previousPrice, finalPrice, discountPct, id]);

        try {
            await db.query(`
                INSERT INTO notifications (user_id, title, message, type)
                VALUES (?, ?, ?, 'price_decay')
            `, [
                r.user_id,
                `Clearance Markdown Applied: ${r.title}`,
                `Listing price reduced from ₹${previousPrice} to ₹${finalPrice} (-${discountPct}%). Item boosted in search!`
            ]);
        } catch (nErr) {}

        res.json({
            message: "30-day price decay applied successfully!",
            previous_price: previousPrice,
            new_price: finalPrice,
            decay_discount_pct: discountPct
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources/:id/convert-to-donate - 1-Click convert unsold listing to 100% Free Campus Donation
const convertToDonate = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (rows.length === 0) return res.status(404).json({ message: "Resource not found" });
        const r = rows[0];

        await db.query(`
            UPDATE resources SET
                transaction_type = 'Donate',
                final_listing_price = 0,
                seller_expected_price = 0
            WHERE resource_id = ?
        `, [id]);

        try {
            await db.query(`
                INSERT INTO notifications (user_id, title, message, type)
                VALUES (?, ?, ?, 'donate_conversion')
            `, [
                r.user_id,
                `Converted to Free Donation: ${r.title}`,
                `Your resource is now listed as 100% Free for any student in need. Thank you for circular campus reuse!`
            ]);
        } catch (nErr) {}

        res.json({ message: "Listing converted to 100% Free Campus Donation!" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources/:id/simulate-aging - Viva demonstration aging simulator
const simulateAging = async (req, res) => {
    try {
        const { id } = req.params;
        const { days = 35 } = req.body;

        const [rows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (rows.length === 0) return res.status(404).json({ message: "Resource not found" });

        const daysNum = Number(days);

        if (daysNum === 0) {
            // Reset to Day 0
            await db.query(`
                UPDATE resources SET
                    placed_date = CURDATE(),
                    created_at = NOW(),
                    last_verified_at = NOW(),
                    verification_expires_at = DATE_ADD(NOW(), INTERVAL 35 DAY),
                    verification_status = 'Campus Verified',
                    reverification_notified_day25 = FALSE,
                    reverification_notified_day28 = FALSE,
                    is_paused = FALSE,
                    pause_reason = NULL,
                    price_decay_applied = FALSE,
                    decay_discount_pct = 0,
                    final_listing_price = COALESCE(original_listing_price, final_listing_price)
                WHERE resource_id = ?
            `, [id]);

            return res.json({ message: "Listing age reset to Day 0 (Today) with fresh 35-day cycle." });
        }

        // Fast-forward
        const vStatus = daysNum >= 42 ? "Listing Paused" : (daysNum >= 35 ? "Re-upload Required (35 Days Expired)" : "Campus Verified");
        const isPaused = daysNum >= 42 ? 1 : 0;
        const pauseReason = daysNum >= 42 ? "verification_expired" : null;

        await db.query(`
            UPDATE resources SET
                placed_date = DATE_SUB(NOW(), INTERVAL ? DAY),
                created_at = DATE_SUB(NOW(), INTERVAL ? DAY),
                last_verified_at = DATE_SUB(NOW(), INTERVAL ? DAY),
                verification_expires_at = DATE_ADD(DATE_SUB(NOW(), INTERVAL ? DAY), INTERVAL 35 DAY),
                verification_status = ?,
                is_paused = ?,
                pause_reason = ?
            WHERE resource_id = ?
        `, [daysNum, daysNum, daysNum, daysNum, vStatus, isPaused, pauseReason, id]);

        res.json({
            message: `Successfully simulated ${daysNum} days passing. Status set to: ${vStatus}`,
            days_simulated: daysNum,
            verification_status: vStatus
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// PUT /api/resources/:id - Update resource
const updateResource = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            title,
            description,
            category,
            transaction_type,
            original_price,
            item_age_months,
            working_condition,
            physical_condition,
            seller_expected_price,
            final_listing_price,
            borrow_days,
            borrow_duration,
            borrow_deposit,
            status
        } = req.body;

        const [existing] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (existing.length === 0) return res.status(404).json({ message: "Resource not found" });
        const current = existing[0];

        // Authorization check
        if (req.user && Number(req.user.user_id) !== Number(current.user_id)) {
            return res.status(403).json({ message: "You are not authorized to edit this listing." });
        }

        await db.query(`
            UPDATE resources SET
                title = COALESCE(?, title),
                description = COALESCE(?, description),
                category = COALESCE(?, category),
                transaction_type = COALESCE(?, transaction_type),
                original_price = COALESCE(?, original_price),
                item_age_months = COALESCE(?, item_age_months),
                working_condition = COALESCE(?, working_condition),
                physical_condition = COALESCE(?, physical_condition),
                seller_expected_price = COALESCE(?, seller_expected_price),
                final_listing_price = COALESCE(?, final_listing_price),
                borrow_days = COALESCE(?, borrow_days),
                borrow_duration = COALESCE(?, borrow_duration),
                borrow_deposit = COALESCE(?, borrow_deposit),
                status = COALESCE(?, status)
            WHERE resource_id = ?
        `, [
            title ? title.trim() : null,
            description !== undefined ? description : null,
            category || null,
            transaction_type || null,
            original_price != null ? Number(original_price) : null,
            item_age_months != null ? Number(item_age_months) : null,
            working_condition || null,
            physical_condition || null,
            seller_expected_price != null ? Number(seller_expected_price) : null,
            final_listing_price != null ? Number(final_listing_price) : null,
            borrow_days != null ? Number(borrow_days) : null,
            borrow_duration || null,
            borrow_deposit != null ? Number(borrow_deposit) : null,
            status || null,
            id
        ]);

        res.json({ message: "Resource updated successfully" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// DELETE /api/resources/:id - Delete resource
const deleteResource = async (req, res) => {
    try {
        const { id } = req.params;
        const [existing] = await db.query("SELECT user_id FROM resources WHERE resource_id = ?", [id]);
        if (existing.length === 0) return res.status(404).json({ message: "Resource not found" });

        if (req.user && Number(req.user.user_id) !== Number(existing[0].user_id) && req.user.role !== "admin") {
            return res.status(403).json({ message: "Unauthorized to delete this resource." });
        }

        await db.query("DELETE FROM resources WHERE resource_id = ?", [id]);
        res.json({ message: "Resource deleted successfully" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// PUT /api/resources/:id/status - Update status
const updateResourceStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const validStatuses = ["Available", "Requested", "Donated", "Exchanged", "Unavailable"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: "Invalid status value" });
        }
        await db.query("UPDATE resources SET status = ? WHERE resource_id = ?", [status, id]);
        res.json({ message: `Resource status updated to ${status}` });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// PUT /api/resources/:id/final-price - Update final price
const updateFinalPrice = async (req, res) => {
    try {
        const { id } = req.params;
        const { final_listing_price } = req.body;
        await db.query("UPDATE resources SET final_listing_price = ? WHERE resource_id = ?", [Number(final_listing_price), id]);
        res.json({ message: "Listing price updated" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources/:id/re-upload - Re-upload item to marketplace with fresh 35-day cycle, updated quality & price
const reuploadResource = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            placed_date,
            physical_condition,
            working_condition,
            final_listing_price,
            media_url
        } = req.body;

        const [rows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (rows.length === 0) return res.status(404).json({ message: "Resource not found" });
        const r = rows[0];

        // Authorization check if user attached
        if (req.user && Number(req.user.user_id) !== Number(r.user_id)) {
            return res.status(403).json({ message: "You are not authorized to re-upload this listing." });
        }

        const newPlacedDate = placed_date ? new Date(placed_date) : new Date();
        const newPhys = physical_condition || r.physical_condition || "Good";
        const newWork = working_condition || r.working_condition || "Fully Working";

        // Increment age by 1 month for the 35 days passed
        const effectiveAge = Math.max(0, (Number(r.item_age_months) || 0) + 1);

        const newAiPrice = r.original_price && r.transaction_type === "Sell"
            ? calculateRecommendedPrice({
                original_price: r.original_price,
                item_age_months: effectiveAge,
                category: r.category,
                working_condition: newWork,
                physical_condition: newPhys
            })
            : r.ai_recommended_price;

        const updatedFinalPrice = final_listing_price != null && final_listing_price !== ""
            ? Number(final_listing_price)
            : (newAiPrice || r.final_listing_price || 0);

        await db.query(`
            UPDATE resources SET
                placed_date = ?,
                created_at = ?,
                physical_condition = ?,
                working_condition = ?,
                ai_recommended_price = ?,
                final_listing_price = ?,
                item_age_months = ?,
                last_verified_at = ?,
                verification_expires_at = DATE_ADD(?, INTERVAL 35 DAY),
                verification_status = 'Campus Verified',
                reverification_notified_day25 = FALSE,
                reverification_notified_day28 = FALSE,
                is_paused = FALSE,
                pause_reason = NULL,
                price_decay_applied = FALSE,
                decay_discount_pct = 0,
                status = 'Available'
            WHERE resource_id = ?
        `, [
            newPlacedDate,
            newPlacedDate,
            newPhys,
            newWork,
            newAiPrice,
            updatedFinalPrice,
            effectiveAge,
            newPlacedDate,
            newPlacedDate,
            id
        ]);

        if (media_url) {
            try {
                await db.query(`
                    INSERT INTO resource_media
                    (resource_id, media_type, media_url, verification_status, captured_at, uploaded_at)
                    VALUES (?, 'Photo', ?, 'Verified', NOW(), NOW())
                `, [id, media_url]);
            } catch (mErr) {}
        }

        try {
            await db.query(`
                INSERT INTO notifications (user_id, title, message, type)
                VALUES (?, ?, ?, 'reupload')
            `, [
                r.user_id,
                `Item Re-uploaded to Marketplace: ${r.title}`,
                `Your item "${r.title}" has been re-uploaded with fresh 35-day marketplace cycle. Condition updated to ${newPhys} / ${newWork}, new price set to ₹${updatedFinalPrice}.`
            ]);
        } catch (nErr) {}

        const [updatedRows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);

        res.json({
            message: "Listing successfully re-uploaded to marketplace for 35 days!",
            resource: updatedRows[0],
            new_final_price: updatedFinalPrice,
            physical_condition: newPhys,
            working_condition: newWork,
            placed_date: newPlacedDate.toISOString(),
            expires_at: new Date(newPlacedDate.getTime() + 35 * 24 * 60 * 60 * 1000).toISOString()
        });
    } catch (error) {
        console.error("Re-upload error:", error);
        res.status(500).json({ message: error.message });
    }
};

// POST /api/resources/:id/return - Mark borrowed resource as returned back to owner (Available again)
const returnBorrowedResource = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.query("SELECT * FROM resources WHERE resource_id = ?", [id]);
        if (rows.length === 0) return res.status(404).json({ message: "Resource not found" });
        const r = rows[0];

        // Update status to Available
        await db.query("UPDATE resources SET status = 'Available', is_paused = FALSE WHERE resource_id = ?", [id]);

        // Update any completed transaction for this resource to Returned
        try {
            await db.query("UPDATE transactions SET transaction_status = 'Returned' WHERE resource_id = ? AND transaction_status = 'Completed'", [id]);
        } catch (txErr) {}

        // Send notifications
        try {
            await db.query("INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, 'borrow_returned')", [
                r.user_id,
                `Borrowed Item Returned: ${r.title}`,
                `Your item "${r.title}" has been marked as returned! It is now active and Available in the campus marketplace again.`
            ]);
        } catch (nErr) {}

        res.json({
            message: "Item marked as returned successfully! It is now Available in the campus marketplace.",
            status: "Available"
        });
    } catch (error) {
        console.error("Return resource error:", error);
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getResources,
    getResourceById,
    getUserResources,
    getVerificationChallenge,
    predictAIPrice,
    calculateBorrowPrice,
    parseBorrowDays,
    createResource,
    reverifyCondition,
    reuploadResource,
    returnBorrowedResource,
    applyPriceDecay,
    convertToDonate,
    simulateAging,
    updateResource,
    deleteResource,
    updateResourceStatus,
    updateFinalPrice
};
