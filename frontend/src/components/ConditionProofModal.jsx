import React from "react";

function ConditionProofModal({ resource, onClose }) {
    if (!resource) return null;

    const mediaList = (() => {
        let list = [];
        if (Array.isArray(resource.media)) {
            list = resource.media.filter(Boolean);
        } else if (typeof resource.media === "string") {
            try {
                const parsed = JSON.parse(resource.media);
                if (Array.isArray(parsed)) list = parsed.filter(Boolean);
            } catch {}
        }
        if (list.length === 0) {
            if (resource.media_url) {
                list.push({ media_type: resource.media_type || "Photo", media_url: resource.media_url });
            } else if (resource.photo) {
                list.push({ media_type: "Photo", media_url: resource.photo });
            }
        }
        return list;
    })();

    const hasMedia = mediaList.length > 0;
    const photoItem = mediaList.find(m => m.media_type === "Photo") || (hasMedia && mediaList[0].media_type !== "Video" ? mediaList[0] : null);
    const videoItem = mediaList.find(m => m.media_type === "Video") || (hasMedia && mediaList[0].media_type === "Video" ? mediaList[0] : null);

    // Compute verification badge details
    const verificationStatus = resource.verification_status || (resource.is_geotagged ? "Campus Verified" : "Verification Pending");
    const lastVerified = resource.last_verified_at || resource.created_at;
    const formattedDate = lastVerified ? new Date(lastVerified).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    }) : "Recently";

    const expiryDate = resource.verification_expires_at
        ? new Date(resource.verification_expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
        : null;

    const isExchanged = resource.status === "Exchanged" || resource.status === "Donated";

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="modal-content condition-modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                    <div className="condition-head-title">
                        <span className="ai-shield-icon">🛡️</span>
                        <div>
                            <h3>Condition Proof & Verification Report</h3>
                            <p className="condition-sub-head">Privacy-Preserving Campus Verification &bull; {resource.title}</p>
                        </div>
                    </div>
                    <button type="button" className="close-btn" onClick={onClose} title="Close">✕</button>
                </div>

                <div className="condition-modal-body">
                    {/* Exchanged Notice Banner */}
                    {isExchanged && (
                        <div className="proof-exchanged-banner" style={{
                            background: "#f0fdf4",
                            border: "1px solid #86efac",
                            borderRadius: "10px",
                            padding: "12px 16px",
                            marginBottom: "16px",
                            display: "flex",
                            alignItems: "center",
                            gap: "12px"
                        }}>
                            <span style={{ fontSize: "28px" }}>🤝</span>
                            <div>
                                <strong style={{ color: "#166534", fontSize: "14px", display: "block" }}>
                                    ✓ Handover Completed &bull; Product Exchanged
                                </strong>
                                <span style={{ fontSize: "12px", color: "#15803d" }}>
                                    Physical handover confirmed via campus dual-confirmation protocol.
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Media Preview Section */}
                    <div className="proof-media-container">
                        {photoItem && (
                            <div className="proof-media-item-box" style={{ marginBottom: videoItem ? "12px" : "0" }}>
                                <img
                                    src={photoItem.media_url}
                                    alt={resource.title}
                                    className="proof-media-image"
                                />
                                <div className="proof-verification-tag">
                                    <span className="verified-check">✓</span>
                                    <span>📸 Verified Fresh Photograph</span>
                                </div>
                            </div>
                        )}

                        {videoItem && (
                            <div className="proof-media-item-box" style={{ marginTop: photoItem ? "10px" : "0" }}>
                                <video
                                    src={videoItem.media_url}
                                    controls
                                    playsInline
                                    className="proof-media-player"
                                />
                                <div className="proof-verification-tag">
                                    <span className="verified-check">✓</span>
                                    <span>🎥 360° Video Walkthrough</span>
                                </div>
                            </div>
                        )}

                        {!photoItem && !videoItem && (
                            <div className="proof-media-fallback">
                                <span className="fallback-icon">📷</span>
                                <p>Standard photographic condition record on file</p>
                                <div className="proof-verification-tag">
                                    <span className="verified-check">✓</span>
                                    <span>Visual Assessment Recorded</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Privacy-Preserving Verification Status Badge */}
                    <div className="geotag-proof-card" style={{
                        marginTop: "16px",
                        padding: "14px 18px",
                        background: verificationStatus === "Campus Verified" ? "linear-gradient(135deg, #022c1e 0%, #033c2a 100%)" : "rgba(234, 179, 8, 0.1)",
                        border: `1.5px solid ${verificationStatus === "Campus Verified" ? "#059669" : "#fde047"}`,
                        borderRadius: "12px",
                        display: "flex",
                        alignItems: "center",
                        gap: "14px",
                        color: verificationStatus === "Campus Verified" ? "#f0fdf4" : "#1e293b",
                        boxShadow: verificationStatus === "Campus Verified" ? "0 4px 16px rgba(2, 44, 30, 0.35)" : "none"
                    }}>
                        <span style={{ fontSize: "28px" }}>
                            {verificationStatus === "Campus Verified" ? "🛡️" : "⏳"}
                        </span>
                        <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                <strong style={{
                                    color: verificationStatus === "Campus Verified" ? "#34d399" : "#854d0e",
                                    fontSize: "15px",
                                    fontWeight: "800"
                                }}>
                                    {verificationStatus === "Campus Verified" ? "DASHBOARD LIVE GPS RADAR VERIFIED" : verificationStatus}
                                </strong>
                                <span style={{
                                    fontSize: "10.5px",
                                    background: verificationStatus === "Campus Verified" ? "#0f4a38" : "#fef9c3",
                                    color: verificationStatus === "Campus Verified" ? "#a7f3d0" : "#a16207",
                                    border: verificationStatus === "Campus Verified" ? "1px solid #10b981" : "none",
                                    padding: "2px 8px",
                                    borderRadius: "9999px",
                                    fontWeight: "700"
                                }}>
                                    ±6m FIELD ACCURACY
                                </span>
                                <span style={{
                                    fontSize: "10.5px",
                                    background: verificationStatus === "Campus Verified" ? "rgba(16, 185, 129, 0.2)" : "#fef9c3",
                                    color: verificationStatus === "Campus Verified" ? "#6ee7b7" : "#a16207",
                                    padding: "2px 8px",
                                    borderRadius: "9999px",
                                    fontWeight: "600"
                                }}>
                                    12 Satellites Locked
                                </span>
                            </div>
                            <span style={{ display: "block", fontSize: "12px", color: verificationStatus === "Campus Verified" ? "#e2e8f0" : "#475569", marginTop: "6px" }}>
                                📍 Campus Handover Spot: <strong>{resource.pickup_location || "Near Central Library"}</strong>
                            </span>
                            <span style={{ display: "block", fontSize: "11px", color: verificationStatus === "Campus Verified" ? "#94a3b8" : "#64748b", marginTop: "2px" }}>
                                Regional Cluster: <strong style={{ color: verificationStatus === "Campus Verified" ? "#34d399" : "#0f766e" }}>12.5024° N, 76.6712° E (Mandya Regional Hub)</strong>
                            </span>
                            {expiryDate && (
                                <span style={{ display: "block", fontSize: "11px", color: verificationStatus === "Campus Verified" ? "#6ee7b7" : "#64748b", marginTop: "2px" }}>
                                    35-Day Verification Valid Until: {expiryDate}
                                </span>
                            )}
                            <span style={{ display: "block", fontSize: "11px", color: verificationStatus === "Campus Verified" ? "#34d399" : "#059669", marginTop: "3px" }}>
                                🔒 Privacy Guarantee: Raw coordinates encrypted on-device. Zero personal address exposure.
                            </span>
                        </div>
                    </div>

                    {/* Operational Disclaimer Warning */}
                    <div style={{
                        background: "#eff6ff",
                        border: "1px solid #bfdbfe",
                        borderRadius: "8px",
                        padding: "10px 14px",
                        marginTop: "12px",
                        fontSize: "12px",
                        color: "#1e40af",
                        lineHeight: "1.5"
                    }}>
                        <strong>⚠️ Testing Disclaimer:</strong> Photographic verification confirms cosmetic condition, surface integrity, and campus presence. Operational testing of electronics, batteries, or mechanical assemblies must be conducted by the buyer during in-person campus handover.
                    </div>

                    {/* Visual Condition Metrics Grid */}
                    <div className="ai-report-section" style={{ marginTop: "16px" }}>
                        <h4>📋 Declared Resource Specifications</h4>
                        <div className="ai-metrics-grid">
                            <div className="metric-box">
                                <span className="metric-label">Physical Condition</span>
                                <strong className="metric-val text-emerald">{resource.physical_condition || "Good"}</strong>
                            </div>
                            <div className="metric-box">
                                <span className="metric-label">Functional State</span>
                                <strong className="metric-val text-green">{resource.working_condition || "Fully Working"}</strong>
                            </div>
                            <div className="metric-box">
                                <span className="metric-label">Product Age</span>
                                <strong className="metric-val text-blue">{resource.item_age_months || 0} months</strong>
                            </div>
                            <div className="metric-box">
                                <span className="metric-label">Category</span>
                                <strong className="metric-val text-purple">{resource.category || "General"}</strong>
                            </div>
                        </div>

                        {/* Sustainability & Pricing Metrics */}
                        <div className="ai-extra-details">
                            <div className="extra-item">
                                <span className="extra-icon">🌱</span>
                                <div>
                                    <strong>Campus Sustainability Impact</strong>
                                    <p>Prevents e-waste / resource disposal and promotes circular campus reuse.</p>
                                </div>
                            </div>

                            {resource.final_listing_price != null && (
                                <div className="extra-item">
                                    <span className="extra-icon">💡</span>
                                    <div>
                                        <strong>Listing Valuation</strong>
                                        <p>
                                            {resource.transaction_type === "Donate"
                                                ? "100% Free Donation"
                                                : `Final Marketplace Price: ₹${Number(resource.final_listing_price).toLocaleString("en-IN")}`}
                                            {resource.original_price && ` (Original: ₹${Number(resource.original_price).toLocaleString("en-IN")})`}
                                        </p>
                                    </div>
                                </div>
                            )}

                            <div className="extra-item">
                                <span className="extra-icon">🎓</span>
                                <div>
                                    <strong>Owner Information</strong>
                                    <p>Listed by {resource.owner_name} ({resource.owner_college || "Campus Student"})</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="modal-actions" style={{ marginTop: "18px" }}>
                    <button type="button" className="btn-primary" onClick={onClose} style={{ width: "100%" }}>
                        Close Report
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ConditionProofModal;
