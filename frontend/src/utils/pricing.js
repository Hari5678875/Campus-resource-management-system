// Shared pricing & borrow calculation helpers matching backend/controllers/resourceController.js

export const CATEGORY_DEPRECIATION_RATES = {
    Books: 0.15,
    Notes: 0.10,
    Electronics: 0.20,
    "Lab Equipment": 0.15,
    Components: 0.20,
    Other: 0.15
};

export const WORKING_MULTIPLIERS = {
    "Fully Working": 1.0,
    "Minor Issue": 0.80,
    "Not Working": 0.40
};

export const PHYSICAL_SELL_MULTIPLIERS = {
    Excellent: 1.05,
    Good: 1.0,
    Average: 0.90,
    Poor: 0.75
};

export const PHYSICAL_BORROW_MULTIPLIERS = {
    Excellent: 1.0,
    Good: 1.0,
    Average: 0.90,
    Poor: 0.75
};

export function parseBorrowDays(borrowDays, borrowDuration) {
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
}

export function calculateSellFairPrice({
    original_price,
    item_age_months,
    category,
    working_condition,
    physical_condition
}) {
    const orig = Number(original_price);
    if (!orig || orig <= 0) return null;

    const yearlyDep = CATEGORY_DEPRECIATION_RATES[category] ?? 0.15;
    const ageYears = Math.max(0, Number(item_age_months) || 0) / 12;
    let est = orig * Math.pow(1 - yearlyDep, ageYears);

    est *= WORKING_MULTIPLIERS[working_condition] ?? 1.0;
    est *= PHYSICAL_SELL_MULTIPLIERS[physical_condition] ?? 1.0;

    return Math.min(orig, Math.max(0, Math.round(est)));
}

/**
 * Calculate day-based Borrow rental fee from original price.
 * Benchmark: ₹1,500 original price for 7 days (1 week) = ₹200 (2/15 per week, 2/105 per day),
 * adjusted by condition and capped at 75% of original price.
 */
export function calculateBorrowFee({
    original_price,
    borrow_days,
    borrow_duration,
    working_condition = "Fully Working",
    physical_condition = "Good"
}) {
    const orig = Number(original_price);
    if (!orig || orig <= 0) return null;

    const days = parseBorrowDays(borrow_days, borrow_duration);
    const weeklyRate = 2 / 15; // 13.333% per week -> 1500 * 2/15 = 200
    const workFactor = WORKING_MULTIPLIERS[working_condition] ?? 1.0;
    const physFactor = PHYSICAL_BORROW_MULTIPLIERS[physical_condition] ?? 1.0;
    const maxCap = Math.round(orig * 0.75);

    const rawFee = orig * weeklyRate * (days / 7) * workFactor * physFactor;
    const fee = Math.min(maxCap, Math.max(0, Math.round(rawFee)));
    const weeklyFee = Math.min(maxCap, Math.max(0, Math.round(orig * weeklyRate * workFactor * physFactor)));
    const perDayFee = Number((fee / days).toFixed(2));

    return {
        fee,
        weeklyFee,
        perDayFee,
        days,
        maxCap,
        workFactor,
        physFactor
    };
}
