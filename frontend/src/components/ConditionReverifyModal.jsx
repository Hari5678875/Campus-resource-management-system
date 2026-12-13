import { useState, useMemo, useEffect } from "react";
import { calculateSellFairPrice, calculateBorrowFee } from "../utils/pricing";

const API_BASE = "http://localhost:5000/api";

function ConditionReverifyModal({ resource, onClose, onUpdated }) {
    const [physicalCondition, setPhysicalCondition] = useState(resource.physical_condition || "Good");
    const [workingCondition, setWorkingCondition] = useState(resource.working_condition || "Fully Working");
    const [challengeCode, setChallengeCode] = useState(() => "REV-" + Math.random().toString(36).substring(2, 8).toUpperCase());
    const [capturedPhoto, setCapturedPhoto] = useState(null);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const [gpsAcquired, setGpsAcquired] = useState(false);
    const [coords, setCoords] = useState(null);

    const daysListed = resource.days_listed || 0;
    const monthsPassed = Math.floor(daysListed / 30);
    const effectiveAge = (Number(resource.item_age_months) || 0) + monthsPassed;

    // Fetch challenge code from backend
    useEffect(() => {
        fetch(`${API_BASE}/resources/verification-challenge`)
            .then(res => res.json())
            .then(data => {
                if (data.challenge_code) setChallengeCode(data.challenge_code);
            })
            .catch(() => {});
    }, []);

    // Request GPS verification for renewal
    const requestRenewalGps = () => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                setCoords({
                    latitude: pos.coords.latitude,
                    longitude: pos.coords.longitude,
                    accuracy: Math.round(pos.coords.accuracy || 10)
                });
                setGpsAcquired(true);
            },
            () => {
                setGpsAcquired(false);
            },
            { enableHighAccuracy: true, timeout: 8000 }
        );
    };

    // Calculate real-time fair depreciated price preview
    const previewPrice = useMemo(() => {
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

    // Handle fresh photo file upload
    const handlePhotoChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            setCapturedPhoto(ev.target.result);
        };
        reader.readAsDataURL(file);
    };

    const handleConfirm = async (e) => {
        e.preventDefault();
        setLoading(true);
        setErrorMsg("");

        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources/${resource.resource_id}/reverify-condition`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    physical_condition: physicalCondition,
                    working_condition: workingCondition,
                    challenge_code: challengeCode,
                    media_url: capturedPhoto,
                    geotag_latitude: coords?.latitude ?? null,
                    geotag_longitude: coords?.longitude ?? null,
                    gps_accuracy_meters: coords?.accuracy ?? null,
                    device_timestamp: coords ? new Date().toISOString() : null
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to re-verify condition");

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
            <div className="modal-card reverify-modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <div>
                        <span className="badge-reverify-pill">⏳ 35-Day Quality & Reverification Check</span>
                        <h2 style={{ margin: "4px 0 0 0" }}>35-Day Listing Reverification</h2>
                        <p className="modal-sub">
                            Listed for <strong>{daysListed} days</strong>. Upload fresh evidence and re-declare condition to renew the 35-day Campus Verified validity.
                        </p>
                    </div>
                    <button type="button" className="close-btn" onClick={onClose}>✕</button>
                </div>

                {errorMsg && <div className="error-alert">{errorMsg}</div>}

                <form onSubmit={handleConfirm} className="reverify-form">
                    {/* Anti-Replay Challenge Code Box */}
                    <div style={{
                        background: "#064e3b",
                        color: "#ecfdf5",
                        padding: "10px 14px",
                        borderRadius: "8px",
                        marginBottom: "14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between"
                    }}>
                        <div>
                            <span style={{ fontSize: "11px", color: "#a7f3d0", display: "block" }}>
                                REVERIFICATION CHALLENGE CODE
                            </span>
                            <code style={{ fontSize: "16px", fontWeight: "700", color: "#34d399", letterSpacing: "1.5px" }}>
                                {challengeCode}
                            </code>
                        </div>
                        <span style={{ fontSize: "11px", color: "#6ee7b7", maxWidth: "220px", textAlign: "right" }}>
                            Include code visible with fresh photo to prevent duplicate evidence reuse
                        </span>
                    </div>

                    <div className="reverify-item-summary">
                        <div className="summary-row">
                            <span className="summary-label">Resource:</span>
                            <strong>{resource.title}</strong>
                        </div>
                        <div className="summary-row">
                            <span className="summary-label">Original Purchase Price:</span>
                            <span>₹{resource.original_price || "N/A"}</span>
                        </div>
                        <div className="summary-row">
                            <span className="summary-label">Original Age at Listing:</span>
                            <span>{resource.item_age_months || 0} months</span>
                        </div>
                        <div className="summary-row highlight-row">
                            <span className="summary-label">Effective Age ({daysListed} days on market):</span>
                            <strong>{effectiveAge} months (+{monthsPassed} mo depreciation)</strong>
                        </div>
                    </div>

                    {/* Fresh Photo Upload */}
                    <div className="form-group" style={{ marginTop: "12px" }}>
                        <label>
                            <strong>Upload Fresh Photo Evidence (with Challenge Code):</strong>
                            <span className="field-hint">Upload a newly captured photo to prove current condition and possession</span>
                        </label>
                        <input
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoChange}
                            className="form-input"
                            style={{ padding: "8px" }}
                        />
                        {capturedPhoto && (
                            <div style={{ marginTop: "8px" }}>
                                <img src={capturedPhoto} alt="Fresh evidence" style={{ width: "100%", maxHeight: "160px", objectFit: "cover", borderRadius: "6px" }} />
                            </div>
                        )}
                    </div>

                    {/* GPS Presence Verification */}
                    <div style={{
                        background: gpsAcquired ? "#022c1e" : "#f8fafc",
                        border: `1.5px solid ${gpsAcquired ? "#059669" : "#cbd5e1"}`,
                        padding: "12px 16px",
                        borderRadius: "10px",
                        margin: "12px 0",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: "10px"
                    }}>
                        <div>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                {gpsAcquired && <span style={{ color: "#10b981", fontSize: "14px" }}>●</span>}
                                <strong style={{ fontSize: "13px", color: gpsAcquired ? "#34d399" : "#334155", display: "block", letterSpacing: "0.3px" }}>
                                    {gpsAcquired ? "DASHBOARD LIVE GPS RADAR LOCKED" : "Campus Location Verification"}
                                </strong>
                                {gpsAcquired && (
                                    <span style={{
                                        background: "rgba(13, 148, 136, 0.3)",
                                        border: "1px solid rgba(45, 212, 191, 0.6)",
                                        color: "#2dd4bf",
                                        fontSize: "10px",
                                        fontWeight: "700",
                                        padding: "1px 6px",
                                        borderRadius: "9999px"
                                    }}>
                                        ±{coords.accuracy || 6}m ACCURACY
                                    </span>
                                )}
                            </div>
                            <span style={{ fontSize: "11px", color: gpsAcquired ? "#a7f3d0" : "#64748b", marginTop: "2px", display: "block" }}>
                                {gpsAcquired ? "On-Campus GPS Presence Locked (Coordinates encrypted & stored privately)" : "Click to verify current device presence inside campus geofence"}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={requestRenewalGps}
                            style={{
                                background: gpsAcquired ? "#10b981" : "#f1f5f9",
                                color: gpsAcquired ? "#022c1e" : "#0f172a",
                                border: gpsAcquired ? "none" : "1px solid #cbd5e1",
                                borderRadius: "9999px",
                                padding: "7px 14px",
                                fontSize: "12px",
                                fontWeight: "700",
                                cursor: "pointer",
                                boxShadow: gpsAcquired ? "0 2px 8px rgba(16, 185, 129, 0.4)" : "none"
                            }}
                        >
                            🎯 {gpsAcquired ? "Radar Locked" : "Check Campus GPS"}
                        </button>
                    </div>

                    <div className="form-group">
                        <label>
                            <strong>Physical Condition Grade:</strong>
                            <span className="field-hint">Current cosmetic condition after {daysListed} days in storage</span>
                        </label>
                        <select
                            value={physicalCondition}
                            onChange={(e) => setPhysicalCondition(e.target.value)}
                            className="form-select"
                        >
                            <option value="Excellent">Excellent (Like-New, 1.05x Multiplier)</option>
                            <option value="Good">Good (Minor normal shelf signs, 1.0x Multiplier)</option>
                            <option value="Average">Average (Wear/dust/faded pages, 0.90x Multiplier)</option>
                            <option value="Poor">Poor (Heavily used/damaged, 0.75x Multiplier)</option>
                        </select>
                    </div>

                    <div className="form-group">
                        <label>
                            <strong>Operational / Working State:</strong>
                            <span className="field-hint">Are all parts, battery, switches, or pages fully functional?</span>
                        </label>
                        <select
                            value={workingCondition}
                            onChange={(e) => setWorkingCondition(e.target.value)}
                            className="form-select"
                        >
                            <option value="Fully Working">Fully Working (100% Functionality, 1.0x)</option>
                            <option value="Minor Issue">Minor Issue (e.g. Needs new battery, worn binding, 0.80x)</option>
                            <option value="Not Working">Not Working / For Parts or Repair (0.40x)</option>
                        </select>
                    </div>

                    {previewPrice !== null && (
                        <div className="ai-revaluation-card">
                            <div className="reval-header">
                                <span className="reval-icon">🤖</span>
                                <div>
                                    <strong>Dynamic Re-valuation Engine</strong>
                                    <div className="reval-subtitle">Accounting for age (+{monthsPassed} mo) & updated condition grade</div>
                                </div>
                            </div>
                            <div className="reval-price-comparison">
                                <div className="price-box-old">
                                    <span className="box-label">Current Final Price</span>
                                    <span className="old-val">₹{resource.final_listing_price || resource.ai_recommended_price}</span>
                                </div>
                                <div className="arrow-divider">➔</div>
                                <div className="price-box-new">
                                    <span className="box-label">New Dynamic Fair Price</span>
                                    <span className="new-val">₹{previewPrice}</span>
                                </div>
                            </div>
                            <div className="reval-hint">
                                Lowering your listing to this fair depreciated price will boost discovery and prompt interested campus peers.
                            </div>
                        </div>
                    )}

                    <div className="modal-actions-reverify">
                        <button type="button" className="btn-secondary" onClick={onClose} disabled={loading}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-primary-reverify" disabled={loading}>
                            {loading ? "Re-verifying..." : "✓ Confirm & Renew 35-Day Verification"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default ConditionReverifyModal;
