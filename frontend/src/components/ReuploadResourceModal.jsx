import { useState, useMemo } from "react";
import { calculateSellFairPrice, calculateBorrowFee } from "../utils/pricing";

const API_BASE = "http://localhost:5000/api";

function ReuploadResourceModal({ resource, onClose, onUpdated }) {
    const todayStr = new Date().toISOString().split("T")[0];
    const [placedDate, setPlacedDate] = useState(todayStr);
    const [physicalCondition, setPhysicalCondition] = useState(resource.physical_condition || "Good");
    const [workingCondition, setWorkingCondition] = useState(resource.working_condition || "Fully Working");
    const [capturedPhoto, setCapturedPhoto] = useState(null);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");

    const daysListed = resource.days_listed || 0;
    const monthsPassed = Math.max(1, Math.floor(daysListed / 30));
    const effectiveAge = (Number(resource.item_age_months) || 0) + monthsPassed;

    // Helper: calculate 35 days after selected placement date
    const expiryDateStr = useMemo(() => {
        if (!placedDate) return "";
        const d = new Date(placedDate);
        if (isNaN(d.getTime())) return "";
        d.setDate(d.getDate() + 35);
        return d.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    }, [placedDate]);

    // Calculate real-time fair depreciated price preview taking 35-day aging & quality loss into account
    const calculatedAIPrice = useMemo(() => {
        if (!resource.original_price) return null;
        if (resource.transaction_type === "Sell") {
            return calculateSellFairPrice({
                original_price: resource.original_price,
                item_age_months: effectiveAge,
                category: resource.category,
                working_condition: workingCondition,
                physical_condition: physicalCondition
            });
        }
        if (resource.transaction_type === "Borrow") {
            return calculateBorrowFee({
                original_price: resource.original_price,
                borrow_days: resource.borrow_days,
                borrow_duration: resource.borrow_duration,
                working_condition: workingCondition,
                physical_condition: physicalCondition
            })?.fee ?? null;
        }
        return null;
    }, [resource, effectiveAge, physicalCondition, workingCondition]);

    const [listingPrice, setListingPrice] = useState(
        resource.transaction_type === "Sell" || resource.transaction_type === "Borrow"
            ? (calculatedAIPrice != null ? String(calculatedAIPrice) : (resource.final_listing_price != null ? String(resource.final_listing_price) : ""))
            : ""
    );

    // Update suggested price if condition changed
    const handleWorkingConditionChange = (e) => {
        const val = e.target.value;
        setWorkingCondition(val);
    };

    const handlePhysicalConditionChange = (e) => {
        const val = e.target.value;
        setPhysicalCondition(val);
    };

    // Photo file selection
    const handlePhotoChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            setCapturedPhoto(ev.target.result);
        };
        reader.readAsDataURL(file);
    };

    const handleConfirmReupload = async (e) => {
        e.preventDefault();
        setLoading(true);
        setErrorMsg("");

        try {
            const token = localStorage.getItem("campus_token");
            const finalPriceVal = resource.transaction_type === "Sell"
                ? (listingPrice ? Number(listingPrice) : (calculatedAIPrice || 0))
                : 0;

            const res = await fetch(`${API_BASE}/resources/${resource.resource_id}/re-upload`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    placed_date: placedDate,
                    physical_condition: physicalCondition,
                    working_condition: workingCondition,
                    final_listing_price: finalPriceVal,
                    media_url: capturedPhoto
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to re-upload item");

            if (onUpdated) onUpdated(data);
            onClose();
        } catch (err) {
            setErrorMsg(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="modal-card reupload-modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <div>
                        <span className="badge-reupload-pill">📤 35-Day Marketplace Re-upload</span>
                        <h2 style={{ margin: "4px 0 0 0" }}>Re-upload Item to Marketplace</h2>
                        <p className="modal-sub">
                            After 35 days, items lose market value and physical condition may change. Re-assess quality and price, set your new placement date, and re-upload for another 35 days.
                        </p>
                    </div>
                    <button type="button" className="close-btn" onClick={onClose}>✕</button>
                </div>

                {errorMsg && <div className="error-alert">{errorMsg}</div>}

                <form onSubmit={handleConfirmReupload} className="reupload-form">
                    {/* Item Information Banner */}
                    <div className="reupload-item-summary">
                        <div className="summary-row">
                            <span className="summary-label">Item Title:</span>
                            <strong>{resource.title}</strong>
                        </div>
                        <div className="summary-row">
                            <span className="summary-label">Category:</span>
                            <span>{resource.category}</span>
                        </div>
                        <div className="summary-row">
                            <span className="summary-label">Original Purchase Price:</span>
                            <span>₹{resource.original_price || "N/A"}</span>
                        </div>
                        <div className="summary-row">
                            <span className="summary-label">Previous Listed Price:</span>
                            <span>₹{resource.final_listing_price || "0"}</span>
                        </div>
                        <div className="summary-row highlight-row">
                            <span className="summary-label">Days on Marketplace:</span>
                            <strong>{daysListed} days (+{monthsPassed} month aging depreciation)</strong>
                        </div>
                    </div>

                    {/* New Placement Date & Automatic 35-Day Calculation */}
                    <div className="reupload-date-box" style={{
                        background: "#eff6ff",
                        border: "1.5px solid #93c5fd",
                        borderRadius: "8px",
                        padding: "14px",
                        margin: "14px 0"
                    }}>
                        <label style={{ display: "block" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <strong style={{ color: "#1e40af", fontSize: "14px" }}>
                                    📅 New Date Placed in Marketplace *
                                </strong>
                                <span style={{ fontSize: "11px", background: "#dbeafe", color: "#1e40af", padding: "2px 8px", borderRadius: "4px", fontWeight: "700" }}>
                                    Fresh 35-Day Cycle
                                </span>
                            </div>
                            <input
                                type="date"
                                value={placedDate}
                                onChange={(e) => setPlacedDate(e.target.value)}
                                style={{
                                    width: "100%",
                                    maxWidth: "260px",
                                    padding: "8px 12px",
                                    marginTop: "6px",
                                    borderRadius: "6px",
                                    border: "1px solid #93c5fd",
                                    fontSize: "14px",
                                    fontWeight: "600"
                                }}
                                required
                            />
                        </label>
                        <div style={{
                            marginTop: "10px",
                            padding: "8px 12px",
                            background: "#ffffff",
                            borderRadius: "6px",
                            border: "1px dashed #60a5fa",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "8px"
                        }}>
                            <div>
                                <span style={{ fontSize: "13px", color: "#1d4ed8", fontWeight: "700" }}>
                                    ⏳ Next 35-Day Expiry Date: <u>{expiryDateStr}</u>
                                </span>
                                <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                    Item will be active and verified for the next 35 days in the marketplace.
                                </div>
                            </div>
                            <span style={{ fontSize: "12px", background: "#dbeafe", color: "#1e3a8a", padding: "4px 8px", borderRadius: "4px", fontWeight: "600" }}>
                                35 Days Active
                            </span>
                        </div>
                    </div>

                    {/* Quality Re-assessment (Loss in Quality check) */}
                    <div style={{ margin: "14px 0" }}>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: "#0f172a", marginBottom: "8px" }}>
                            ⚙️ Re-evaluate Quality (Condition Check after 35 Days):
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                            <div className="form-group">
                                <label style={{ fontSize: "12px", fontWeight: "600", color: "#334155" }}>
                                    Working Condition:
                                </label>
                                <select
                                    value={workingCondition}
                                    onChange={handleWorkingConditionChange}
                                    style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                                >
                                    <option value="Fully Working">Fully Working (100% operational)</option>
                                    <option value="Minor Issue">Minor Issue (Functional with minor flaw)</option>
                                    <option value="Not Working">Not Working (Parts / Needs repair)</option>
                                </select>
                            </div>

                            <div className="form-group">
                                <label style={{ fontSize: "12px", fontWeight: "600", color: "#334155" }}>
                                    Physical Cosmetic Condition:
                                </label>
                                <select
                                    value={physicalCondition}
                                    onChange={handlePhysicalConditionChange}
                                    style={{ width: "100%", padding: "8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                                >
                                    <option value="Excellent">Excellent (Like brand new)</option>
                                    <option value="Good">Good (Minor normal wear)</option>
                                    <option value="Average">Average (Visible markings or scratches)</option>
                                    <option value="Poor">Poor (Heavily worn)</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Price Re-assessment (Loss in Price check) */}
                    {resource.transaction_type === "Sell" && (
                        <div style={{
                            margin: "14px 0",
                            padding: "12px",
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px"
                        }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                <strong style={{ fontSize: "13px", color: "#0f172a" }}>
                                    📉 Re-evaluate Price (Loss in Price after 35 Days):
                                </strong>
                                {calculatedAIPrice != null && (
                                    <span style={{ fontSize: "12px", background: "#fef3c7", color: "#92400e", padding: "2px 8px", borderRadius: "4px", fontWeight: "700" }}>
                                        AI Recommended: ₹{calculatedAIPrice}
                                    </span>
                                )}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                <label style={{ flex: 1 }}>
                                    <span style={{ fontSize: "12px", color: "#475569" }}>New Final Listing Price (₹):</span>
                                    <input
                                        type="number"
                                        min="0"
                                        value={listingPrice}
                                        onChange={(e) => setListingPrice(e.target.value)}
                                        placeholder={`e.g. ${calculatedAIPrice || "800"}`}
                                        style={{
                                            width: "100%",
                                            padding: "8px 12px",
                                            marginTop: "4px",
                                            borderRadius: "6px",
                                            border: "1px solid #cbd5e1",
                                            fontWeight: "700",
                                            fontSize: "15px"
                                        }}
                                        required
                                    />
                                </label>
                                {calculatedAIPrice != null && (
                                    <button
                                        type="button"
                                        onClick={() => setListingPrice(String(calculatedAIPrice))}
                                        className="btn-secondary"
                                        style={{ marginTop: "18px", padding: "8px 12px", fontSize: "12px", whiteSpace: "nowrap" }}
                                    >
                                        Use AI ₹{calculatedAIPrice}
                                    </button>
                                )}
                            </div>
                            <div style={{ fontSize: "11px", color: "#64748b", marginTop: "6px" }}>
                                💡 After 35 days without a buyer, lowering price accounts for depreciation and speeds up selling to students.
                            </div>
                        </div>
                    )}

                    {/* Optional Fresh Condition Photo */}
                    <div className="form-group" style={{ margin: "14px 0" }}>
                        <label style={{ fontSize: "12px", fontWeight: "600", color: "#334155" }}>
                            📸 Optional: Upload Fresh Photo Proof
                            <span style={{ display: "block", fontSize: "11px", color: "#64748b", fontWeight: "normal" }}>
                                Take or upload a current picture to show recent physical quality
                            </span>
                        </label>
                        <input
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoChange}
                            style={{ marginTop: "4px", fontSize: "12px" }}
                        />
                        {capturedPhoto && (
                            <div style={{ marginTop: "8px" }}>
                                <img
                                    src={capturedPhoto}
                                    alt="Fresh Preview"
                                    style={{ width: "100px", height: "80px", objectFit: "cover", borderRadius: "6px", border: "1px solid #cbd5e1" }}
                                />
                                <span style={{ fontSize: "11px", color: "#166534", marginLeft: "8px", fontWeight: "600" }}>✓ Fresh photo attached</span>
                            </div>
                        )}
                    </div>

                    {/* Action Buttons */}
                    <div className="modal-actions-row" style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "18px" }}>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={onClose}
                            disabled={loading}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="btn-primary"
                            disabled={loading}
                            style={{
                                background: "#16a34a",
                                color: "white",
                                border: "none",
                                padding: "9px 20px",
                                borderRadius: "6px",
                                fontWeight: "700",
                                cursor: "pointer",
                                fontSize: "13px"
                            }}
                        >
                            {loading ? "Re-uploading..." : "📤 Re-upload Item to Marketplace"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default ReuploadResourceModal;
