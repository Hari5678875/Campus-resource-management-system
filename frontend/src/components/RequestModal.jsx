import { useState, useMemo } from "react";
import { calculateBorrowFee, parseBorrowDays } from "../utils/pricing";

const CAMPUS_LOCATIONS = [
    "Near Central Library (Main Entrance / Reading Hall Lobby)",
    "Near College Administrative Office (Admin Block / Principal Office Foyer)"
];

const CAMPUS_TIMINGS = [
    "09:30 AM - 10:30 AM (College Hours Only)",
    "11:00 AM - 12:00 PM (College Hours Only)",
    "01:00 PM - 02:00 PM (Lunch Break / College Hours)",
    "02:30 PM - 03:30 PM (College Hours Only)",
    "04:00 PM - 05:00 PM (College Hours - Before 5 PM)"
];

function RequestModal({ resource, activeUser, onClose, onSubmit }) {
    const isBorrow = resource?.transaction_type === "Borrow";
    const defaultBorrowDays = parseBorrowDays(resource?.borrow_days, resource?.borrow_duration);
    const [requestedDays, setRequestedDays] = useState(String(defaultBorrowDays));

    const borrowCalc = useMemo(() => {
        if (!isBorrow || !resource?.original_price) return null;
        return calculateBorrowFee({
            original_price: resource.original_price,
            borrow_days: requestedDays || defaultBorrowDays,
            working_condition: resource.working_condition,
            physical_condition: resource.physical_condition
        });
    }, [isBorrow, resource, requestedDays, defaultBorrowDays]);

    const [message, setMessage] = useState(
        isBorrow
            ? `Hi! I would like to borrow your "${resource?.title || "item"}" for ${defaultBorrowDays} days for campus coursework and will return it on time.`
            : "Hi! I'm interested in this resource and would like to coordinate a campus pickup."
    );
    const [meetingLocation, setMeetingLocation] = useState(
        resource?.pickup_location || CAMPUS_LOCATIONS[0]
    );
    const [meetingTime, setMeetingTime] = useState(
        resource?.meeting_time_window || CAMPUS_TIMINGS[1]
    );
    const [submitting, setSubmitting] = useState(false);

    if (!resource) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        const borrowSelection = isBorrow
            ? {
                requested_days: Math.max(1, Number(requestedDays) || defaultBorrowDays),
                proposed_price: borrowCalc ? borrowCalc.fee : (Number(resource.final_listing_price) || 0)
            }
            : null;
        await onSubmit(resource, message, meetingLocation, meetingTime, borrowSelection);
        setSubmitting(false);
    };

    return (
        <div className="modal-backdrop">
            <div className="modal-content" style={{ maxWidth: "520px" }}>
                <div className="modal-header">
                    <h3>{isBorrow ? "🤝 Request to Borrow Resource" : "Request Resource"}</h3>
                    <button type="button" className="close-btn" onClick={onClose}>✕</button>
                </div>

                <div className="modal-item-summary">
                    <h4>{resource.title}</h4>
                    <p className="summary-meta">
                        <strong>Owner:</strong> {resource.owner_name} &bull;{" "}
                        <strong>Type:</strong> {resource.transaction_type} &bull;{" "}
                        {resource.transaction_type === "Sell" && (
                            <strong>Price: ₹{Number(resource.final_listing_price).toLocaleString("en-IN")} {resource.bargain_discount > 0 && `(🏷️ ${resource.bargain_discount}% Bargain Applied)`}</strong>
                        )}
                        {isBorrow && (
                            <strong style={{ color: "#1d4ed8" }}>Loan Period: {resource.borrow_duration || "14 Days (2 Weeks)"}</strong>
                        )}
                    </p>
                    {isBorrow && (
                        <div style={{ margin: "8px 0", padding: "10px 12px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "8px", fontSize: "12px", color: "#1e40af" }}>
                            <div>
                                ⏱️ <strong>Listed Period:</strong> {resource.borrow_duration || `${defaultBorrowDays} Days`} &bull; 💰 <strong>Deposit:</strong> {Number(resource.borrow_deposit) > 0 ? `₹${resource.borrow_deposit} (Refundable)` : "No Deposit"}
                            </div>
                            {resource.original_price && (
                                <div style={{ marginTop: "8px", paddingTop: "8px", borderTop: "1px dashed #93c5fd" }}>
                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                                        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "700" }}>
                                            <span>Borrow Days Needed:</span>
                                            <input
                                                type="number"
                                                min="1"
                                                max="180"
                                                value={requestedDays}
                                                onChange={(e) => setRequestedDays(e.target.value)}
                                                style={{ width: "70px", padding: "4px 8px", borderRadius: "5px", border: "1px solid #60a5fa", fontWeight: "700" }}
                                            />
                                        </label>
                                        {borrowCalc && (
                                            <div style={{ textAlign: "right" }}>
                                                <strong style={{ fontSize: "15px", color: "#047857" }}>
                                                    Calculated Fee: ₹{borrowCalc.fee.toLocaleString("en-IN")}
                                                </strong>
                                                <div style={{ fontSize: "11px", color: "#1e40af" }}>
                                                    Original: ₹{Number(resource.original_price).toLocaleString("en-IN")} &bull; ₹{borrowCalc.weeklyFee}/week (~₹{borrowCalc.perDayFee}/day)
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                    {resource.ai_recommended_price && resource.transaction_type === "Sell" && (
                        <p style={{ fontSize: "12px", color: "#10b981", margin: "2px 0 0" }}>
                            🤖 AI Fair Value: ₹{Number(resource.ai_recommended_price).toLocaleString("en-IN")} &bull; AI Price Status: <strong>{resource.ai_price_status || "Accepted"}</strong>
                        </p>
                    )}
                    <p style={{ fontSize: "11px", color: "#047857", background: "#ecfdf5", padding: "4px 8px", borderRadius: "6px", margin: "6px 0 0" }}>
                        📞 Once the seller accepts your request, their phone number will be shared with you to coordinate pickup.
                    </p>
                </div>

                <form onSubmit={handleSubmit}>
                    {/* Restricted Campus Safe Zone Selector */}
                    <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: "10px", padding: "14px", marginBottom: "14px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "7px", marginBottom: "10px" }}>
                            <span style={{ fontSize: "18px" }}>🏛️</span>
                            <strong style={{ fontSize: "13px", color: "#166534" }}>RESTRICTED CAMPUS SAFE MEETUP ZONE (Policy Enforced)</strong>
                        </div>
                        <p style={{ fontSize: "11px", color: "#15803d", margin: "0 0 10px", lineHeight: "1.5" }}>
                            All physical interactions must occur ONLY at designated college spots near the Library or Office, during official college hours (9 AM – 5 PM).
                        </p>

                        <label className="form-group full-width" style={{ marginBottom: "10px" }}>
                            <span style={{ fontWeight: 600, color: "#14532d", fontSize: "12px" }}>Preferred Meeting Spot *</span>
                            <select
                                value={meetingLocation}
                                onChange={e => setMeetingLocation(e.target.value)}
                                required
                                style={{ marginTop: "4px", width: "100%", padding: "8px 10px", borderRadius: "7px", border: "1px solid #86efac", fontSize: "13px" }}
                            >
                                {CAMPUS_LOCATIONS.map(loc => (
                                    <option key={loc} value={loc}>{loc}</option>
                                ))}
                            </select>
                        </label>

                        <label className="form-group full-width">
                            <span style={{ fontWeight: 600, color: "#14532d", fontSize: "12px" }}>Preferred Time Slot (College Hours Only) *</span>
                            <select
                                value={meetingTime}
                                onChange={e => setMeetingTime(e.target.value)}
                                required
                                style={{ marginTop: "4px", width: "100%", padding: "8px 10px", borderRadius: "7px", border: "1px solid #86efac", fontSize: "13px" }}
                            >
                                {CAMPUS_TIMINGS.map(t => (
                                    <option key={t} value={t}>{t}</option>
                                ))}
                            </select>
                        </label>
                    </div>

                    <label className="form-group full-width">
                        <span>Message to Owner</span>
                        <textarea
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            placeholder="Introduce yourself, your branch, and confirm the meetup details above..."
                            rows="3"
                            required
                        />
                    </label>

                    <div className="modal-actions">
                        <button type="button" className="btn-secondary" onClick={onClose}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-primary" disabled={submitting}>
                            {submitting
                                ? "Sending Request..."
                                : isBorrow
                                ? "🤝 Send Borrow Request"
                                : "📩 Send Request with Meetup Details"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default RequestModal;

