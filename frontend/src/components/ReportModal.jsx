import { useState } from "react";

const API_BASE = "http://localhost:5000/api";

function ReportModal({ resource, activeUser, onClose }) {
    const [reason, setReason] = useState("Misleading description");
    const [description, setDescription] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState("");

    if (!resource) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setError("");

        try {
            const res = await fetch(`${API_BASE}/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    reporter_id: activeUser?.user_id || 1,
                    resource_id: resource.resource_id,
                    reported_user_id: resource.user_id,
                    reason,
                    description: description.trim()
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to submit report");

            setSubmitted(true);
        } catch (err) {
            setError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="modal-backdrop">
            <div className="modal-content">
                <div className="modal-header">
                    <h3>Report Listing</h3>
                    <button type="button" className="close-btn" onClick={onClose}>✕</button>
                </div>

                {submitted ? (
                    <div className="modal-success">
                        <p>✓ Thank you. Your report has been submitted to campus moderators for review.</p>
                        <button type="button" className="btn-primary" onClick={onClose}>
                            Close
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit}>
                        <p>Reporting: <strong>{resource.title}</strong></p>

                        <label className="form-group full-width">
                            <span>Reason for report</span>
                            <select value={reason} onChange={(e) => setReason(e.target.value)}>
                                <option value="Misleading description">Misleading description or condition</option>
                                <option value="Inappropriate item">Inappropriate or prohibited item</option>
                                <option value="Overpricing or scam">Overpricing or suspicious listing</option>
                                <option value="Duplicate listing">Duplicate listing</option>
                                <option value="Other">Other violation</option>
                            </select>
                        </label>

                        <label className="form-group full-width">
                            <span>Additional Details</span>
                            <textarea
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Describe the issue in detail..."
                                rows="3"
                            />
                        </label>

                        {error && <p className="error">{error}</p>}

                        <div className="modal-actions">
                            <button type="button" className="btn-secondary" onClick={onClose}>
                                Cancel
                            </button>
                            <button type="submit" className="btn-danger" disabled={submitting}>
                                {submitting ? "Submitting..." : "Submit Report"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}

export default ReportModal;
