import { useEffect, useState } from "react";

const API_BASE = "http://localhost:5000/api";

const SAMPLE_INCOMING = [
    {
        request_id: 101,
        resource_id: 1,
        resource_title: "Data Structures & Algorithms in C++ (4th Edition)",
        resource_category: "Books",
        transaction_type: "Sell",
        final_listing_price: 400.00,
        requester_name: "Priya Patel",
        requester_email: "priya.patel@campus.edu",
        request_message: "Hey Rahul! I need this book for our 3rd sem CS class. Can we meet near the campus library tomorrow?",
        request_status: "Pending",
        requested_at: new Date(Date.now() - 3600000 * 3).toISOString()
    }
];

const SAMPLE_OUTGOING = [
    {
        request_id: 102,
        resource_id: 3,
        resource_title: "Engineering Graphics Mini Drafter & Sheet Holder",
        resource_category: "Lab Equipment",
        transaction_type: "Donate",
        final_listing_price: 0.00,
        owner_name: "Priya Patel",
        owner_email: "priya.patel@campus.edu",
        request_message: "Hi Priya! I would love to take the mini drafter for first-year engineering drawing labs.",
        request_status: "Accepted",
        requested_at: new Date(Date.now() - 86400000).toISOString()
    }
];

const SAMPLE_TRANSACTIONS = [
    {
        transaction_id: 501,
        request_id: 102,
        resource_id: 3,
        owner_id: 2,
        receiver_id: 1,
        transaction_type: "Donate",
        agreed_price: 0.00,
        owner_confirmed: true,
        receiver_confirmed: false,
        transaction_status: "Pending",
        resource_title: "Engineering Graphics Mini Drafter & Sheet Holder",
        owner_name: "Priya Patel",
        receiver_name: "Rahul Sharma",
        created_at: new Date(Date.now() - 7200000).toISOString()
    }
];

function RequestsAndExchanges({ activeUser, onDataChanged, onUpdateResourceStatus, resources = [] }) {
    const [subTab, setSubTab] = useState("incoming"); // "incoming" | "outgoing" | "transactions"
    const [incomingRequests, setIncomingRequests] = useState(SAMPLE_INCOMING);
    const [outgoingRequests, setOutgoingRequests] = useState(SAMPLE_OUTGOING);
    const [transactions, setTransactions] = useState(SAMPLE_TRANSACTIONS);
    const [loading, setLoading] = useState(false);
    const [actionLoadingId, setActionLoadingId] = useState(null);
    const [message, setMessage] = useState("");

    // Accept request modal state (for seller providing phone number)
    const [acceptPhoneModal, setAcceptPhoneModal] = useState(null); // { request, phone }

    // Rating modal state
    const [ratingTx, setRatingTx] = useState(null);
    const [ratingStars, setRatingStars] = useState(5);
    const [ratingFeedback, setRatingFeedback] = useState("");
    const [submittingRating, setSubmittingRating] = useState(false);

    const userId = activeUser?.user_id || 1;

    const getAuthHeaders = () => {
        const token = localStorage.getItem("campus_token");
        return {
            "Content-Type": "application/json",
            ...(token ? { "Authorization": `Bearer ${token}` } : {})
        };
    };

    const fetchData = async () => {
        try {
            setLoading(true);
            const headers = getAuthHeaders();
            const [reqRes, txRes] = await Promise.all([
                fetch(`${API_BASE}/requests/user/${userId}`, { headers }),
                fetch(`${API_BASE}/transactions/user/${userId}`, { headers })
            ]);

            if (reqRes.ok) {
                const reqData = await reqRes.json();
                setIncomingRequests(reqData.incoming || []);
                setOutgoingRequests(reqData.outgoing || []);
            } else {
                setIncomingRequests(SAMPLE_INCOMING);
                setOutgoingRequests(SAMPLE_OUTGOING);
            }

            if (txRes.ok) {
                const txData = await txRes.json();
                setTransactions(Array.isArray(txData) ? txData : []);
            } else {
                setTransactions(SAMPLE_TRANSACTIONS);
            }
        } catch {
            setIncomingRequests(SAMPLE_INCOMING);
            setOutgoingRequests(SAMPLE_OUTGOING);
            setTransactions(SAMPLE_TRANSACTIONS);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [userId]);

    // Accept or Reject Request (with optional phone number when accepting)
    const handleUpdateRequestStatus = async (requestId, status, phoneNumber = null) => {
        try {
            setActionLoadingId(requestId);
            setMessage("");

            const payload = { request_status: status };
            if (phoneNumber) {
                payload.phone_number = phoneNumber.trim();
            }

            const response = await fetch(`${API_BASE}/requests/${requestId}/status`, {
                method: "PUT",
                headers: getAuthHeaders(),
                body: JSON.stringify(payload)
            });

            if (!response.ok) throw new Error("Backend offline or request failed");

            setMessage(`Request ${status.toLowerCase()} successfully!${phoneNumber ? ` Your phone number (${phoneNumber}) was shared with the buyer.` : ""}`);
            setAcceptPhoneModal(null);
            fetchData();
            if (onDataChanged) onDataChanged();
        } catch {
            // Local simulation in demo mode
            setIncomingRequests(prev => prev.map(r => r.request_id === requestId ? { ...r, request_status: status, seller_phone: phoneNumber || r.seller_phone } : r));
            setMessage(`Request ${status.toLowerCase()}!${phoneNumber ? ` Phone number (${phoneNumber}) shared with buyer.` : ""}`);
            setAcceptPhoneModal(null);
        } finally {
            setActionLoadingId(null);
        }
    };

    // Confirm Handover in Transaction
    const handleConfirmTransaction = async (transactionId) => {
        try {
            setActionLoadingId(`tx-${transactionId}`);
            setMessage("");

            const response = await fetch(`${API_BASE}/transactions/${transactionId}/confirm`, {
                method: "PUT",
                headers: getAuthHeaders(),
                body: JSON.stringify({ user_id: userId })
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Failed to confirm handover");

            // If transaction completed, update resource status
            const tx = transactions.find(t => t.transaction_id === transactionId);
            const resId = data.resource_id || tx?.resource_id;
            const newStatus = data.resource_status || (tx?.transaction_type === "Donate" ? "Donated" : (tx?.transaction_type === "Borrow" ? "Borrowed" : "Exchanged"));
            if (data.transaction_status === "Completed" && onUpdateResourceStatus && resId) {
                onUpdateResourceStatus(resId, newStatus);
            }

            setMessage(data.message || (tx?.transaction_type === "Borrow" ? "Handover confirmed! Item is now marked as Borrowed (On Loan)." : "Handover confirmation recorded! Item updated to Already Exchanged."));
            fetchData();
            if (onDataChanged) onDataChanged();
        } catch {
            // Local simulation in demo mode / offline
            let completedResource = null;
            setTransactions(prev => prev.map(t => {
                if (t.transaction_id === transactionId) {
                    const isOwner = Number(userId) === t.owner_id;
                    const updated = {
                        ...t,
                        owner_confirmed: isOwner ? true : t.owner_confirmed,
                        receiver_confirmed: !isOwner ? true : t.receiver_confirmed
                    };
                    if (updated.owner_confirmed && updated.receiver_confirmed) {
                        updated.transaction_status = "Completed";
                        completedResource = {
                            resource_id: t.resource_id,
                            status: t.transaction_type === "Donate" ? "Donated" : (t.transaction_type === "Borrow" ? "Borrowed" : "Exchanged")
                        };
                    }
                    return updated;
                }
                return t;
            }));

            if (completedResource && onUpdateResourceStatus) {
                onUpdateResourceStatus(completedResource.resource_id, completedResource.status);
            }
            if (onDataChanged) onDataChanged();
            setMessage("Physical interaction confirmed! Status updated successfully.");
        } finally {
            setActionLoadingId(null);
        }
    };

    // Mark borrowed item as returned back to owner (Available in marketplace again)
    const handleReturnBorrowedItem = async (resourceId, transactionId) => {
        try {
            setActionLoadingId(`return-${transactionId}`);
            setMessage("");
            const response = await fetch(`${API_BASE}/resources/${resourceId}/return`, {
                method: "POST",
                headers: getAuthHeaders()
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Failed to mark item as returned");

            setMessage(data.message || "Borrowed item returned! It is now active and Available in the marketplace.");
            if (onUpdateResourceStatus) {
                onUpdateResourceStatus(resourceId, "Available");
            }
            fetchData();
            if (onDataChanged) onDataChanged();
        } catch (err) {
            setTransactions(prev => prev.map(t => t.transaction_id === transactionId ? { ...t, transaction_status: "Returned" } : t));
            if (onUpdateResourceStatus) {
                onUpdateResourceStatus(resourceId, "Available");
            }
            setMessage("Borrowed item marked as returned! Status updated to Available in marketplace.");
        } finally {
            setActionLoadingId(null);
        }
    };

    // Submit Rating
    const handleSubmitRating = async (e) => {
        e.preventDefault();
        if (!ratingTx) return;

        try {
            setSubmittingRating(true);
            setMessage("");

            const response = await fetch(`${API_BASE}/ratings`, {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    transaction_id: ratingTx.transaction_id,
                    reviewer_id: userId,
                    rating: ratingStars,
                    feedback: ratingFeedback
                })
            });

            if (!response.ok) throw new Error("Backend offline or rating failed");

            setMessage("Rating and feedback submitted successfully! Thank you for strengthening campus trust.");
            setRatingTx(null);
            fetchData();
            if (onDataChanged) onDataChanged();
        } catch {
            // Local simulation in demo mode
            setTransactions(prev => prev.map(t => t.transaction_id === ratingTx.transaction_id ? { ...t, user_rating: ratingStars } : t));
            setMessage(`Rating of ${ratingStars} stars recorded! (Demo Mode simulation)`);
            setRatingTx(null);
        } finally {
            setSubmittingRating(false);
        }
    };

    return (
        <section className="requests-container">
            <div className="section-header">
                <h2>Requests & Handover Confirmations</h2>
                <p>
                    Manage incoming requests for your listed items, view pending requests you sent, and complete dual-handover confirmations.
                </p>
            </div>

            {/* Sub Tabs */}
            <div className="subtabs-bar">
                <button
                    type="button"
                    className={`subtab-btn ${subTab === "incoming" ? "active" : ""}`}
                    onClick={() => setSubTab("incoming")}
                >
                    Incoming Requests on My Items ({incomingRequests.length})
                </button>
                <button
                    type="button"
                    className={`subtab-btn ${subTab === "outgoing" ? "active" : ""}`}
                    onClick={() => setSubTab("outgoing")}
                >
                    Items I Requested ({outgoingRequests.length})
                </button>
                <button
                    type="button"
                    className={`subtab-btn ${subTab === "transactions" ? "active" : ""}`}
                    onClick={() => setSubTab("transactions")}
                >
                    Exchanges & Handover Tracker ({transactions.length})
                </button>
            </div>

            {message && <div className="toast-banner">{message}</div>}

            {loading ? (
                <div className="loading-spinner">Loading request records...</div>
            ) : (
                <>
                    {/* INCOMING REQUESTS */}
                    {subTab === "incoming" && (
                        <div className="requests-list">
                            {incomingRequests.length === 0 ? (
                                <div className="empty-state">
                                    <p>No students have requested your items yet.</p>
                                </div>
                            ) : (
                                incomingRequests.map((req) => (
                                    <div key={req.request_id} className="request-card">
                                        <div className="req-header">
                                            <div>
                                                <h3>{req.resource_title}</h3>
                                                <span className="badge category-badge">{req.resource_category}</span>
                                                <span className="badge type-badge">{req.transaction_type}</span>
                                            </div>
                                            <span className={`status-pill status-${(req.request_status || "pending").toLowerCase()}`}>
                                                {req.request_status}
                                            </span>
                                        </div>

                                        <div className="req-details">
                                            <p>
                                                <strong>Requested by:</strong> {req.requester_name} ({req.requester_email})
                                            </p>
                                            {req.request_message && (
                                                <p className="req-msg-quote">
                                                    "{req.request_message}"
                                                </p>
                                            )}
                                            <p className="text-muted">
                                                Received on: {new Date(req.requested_at).toLocaleDateString()}
                                            </p>
                                        </div>

                                        {req.request_status === "Pending" && (
                                            <div className="req-actions">
                                                <button
                                                    type="button"
                                                    className="btn-success"
                                                    disabled={actionLoadingId === req.request_id}
                                                    onClick={() => setAcceptPhoneModal({
                                                        request: req,
                                                        phone: activeUser?.phone_number || "9876543210"
                                                    })}
                                                >
                                                    {actionLoadingId === req.request_id ? "Processing..." : "✓ Accept & Share Phone"}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn-danger"
                                                    disabled={actionLoadingId === req.request_id}
                                                    onClick={() => handleUpdateRequestStatus(req.request_id, "Rejected")}
                                                >
                                                    ✕ Decline
                                                </button>
                                            </div>
                                        )}

                                        {req.request_status === "Accepted" && (
                                            <div className="req-accepted-notice">
                                                <span>✓ Accepted!</span>
                                                {req.seller_phone && (
                                                    <div style={{
                                                        background: "#ecfdf5", border: "1px solid #a7f3d0",
                                                        borderRadius: "6px", padding: "6px 10px", marginTop: "6px",
                                                        fontSize: "12px", color: "#065f46"
                                                    }}>
                                                        📱 <strong>Your Shared Phone:</strong> {req.seller_phone} (Shared with {req.requester_name})
                                                    </div>
                                                )}
                                                {/* Campus Meetup Details */}
                                                {(req.meeting_location || req.pickup_location) && (
                                                    <div style={{
                                                        background: "#f0fdf4", border: "1px solid #86efac",
                                                        borderRadius: "8px", padding: "10px 12px", marginTop: "8px",
                                                        fontSize: "12px", color: "#166534", width: "100%"
                                                    }}>
                                                        <strong>🏛️ Restricted Campus Meetup Agreed:</strong>
                                                        <div style={{ marginTop: "4px" }}>
                                                            📍 <strong>Location:</strong> {req.meeting_location || req.pickup_location}
                                                        </div>
                                                        {(req.meeting_time || req.meeting_time_window) && (
                                                            <div>⏰ <strong>Time:</strong> {req.meeting_time || req.meeting_time_window}</div>
                                                        )}
                                                        <div style={{ marginTop: "4px", fontSize: "11px", color: "#15803d" }}>
                                                            ⚠️ Physical interaction restricted to Library/Office only during 9 AM – 5 PM college timings.
                                                        </div>
                                                    </div>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn-outline-small"
                                                    style={{ marginTop: "8px" }}
                                                    onClick={() => setSubTab("transactions")}
                                                >
                                                    Go to Handover Tracker →
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {/* OUTGOING REQUESTS */}
                    {subTab === "outgoing" && (
                        <div className="requests-list">
                            {outgoingRequests.length === 0 ? (
                                <div className="empty-state">
                                    <p>You haven't requested any items yet. Browse the Marketplace to request resources!</p>
                                </div>
                            ) : (
                                outgoingRequests.map((req) => (
                                    <div key={req.request_id} className="request-card">
                                        <div className="req-header">
                                            <div>
                                                <h3>{req.resource_title}</h3>
                                                <span className="badge category-badge">{req.resource_category}</span>
                                                <span className="badge type-badge">{req.transaction_type}</span>
                                            </div>
                                            <span className={`status-pill status-${(req.request_status || "pending").toLowerCase()}`}>
                                                {req.request_status}
                                            </span>
                                        </div>

                                        <div className="req-details">
                                            <p><strong>Owner:</strong> {req.owner_name} ({req.owner_email})</p>
                                            {req.request_message && (
                                                <p className="req-msg-quote">
                                                    Your message: "{req.request_message}"
                                                </p>
                                            )}
                                            <p className="text-muted">
                                                Sent on: {new Date(req.requested_at).toLocaleDateString()}
                                            </p>
                                        </div>

                                        {req.request_status === "Accepted" && (
                                            <div className="req-accepted-notice">
                                                <span>Great! The owner accepted your request.</span>

                                                {/* PROMINENT SELLER CONTACT PHONE CARD */}
                                                <div style={{
                                                    background: "#ecfdf5",
                                                    border: "1.5px solid #10b981",
                                                    borderRadius: "10px",
                                                    padding: "12px 14px",
                                                    marginTop: "10px",
                                                    boxShadow: "0 2px 6px rgba(16,185,129,0.12)"
                                                }}>
                                                    <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#065f46" }}>
                                                        <span style={{ fontSize: "20px" }}>📞</span>
                                                        <div>
                                                            <strong style={{ fontSize: "14px" }}>Seller Contact Phone Number Provided!</strong>
                                                            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#047857" }}>
                                                                The seller accepted your request and shared their phone number to coordinate pickup at the designated college spot:
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                                                        <div style={{ background: "#ffffff", padding: "6px 14px", borderRadius: "6px", border: "1.5px solid #10b981", fontSize: "16px", fontWeight: "800", color: "#065f46" }}>
                                                            📱 {req.seller_phone || req.owner_phone || "9876543210"}
                                                        </div>
                                                        <a
                                                            href={`tel:${req.seller_phone || req.owner_phone || "9876543210"}`}
                                                            style={{ textDecoration: "none", background: "#10b981", color: "#ffffff", padding: "7px 14px", borderRadius: "6px", fontWeight: "700", fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "5px" }}
                                                        >
                                                            📞 Call Seller
                                                        </a>
                                                        <a
                                                            href={`https://wa.me/91${(req.seller_phone || req.owner_phone || "9876543210").replace(/[^0-9]/g, "")}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            style={{ textDecoration: "none", background: "#25D366", color: "#ffffff", padding: "7px 14px", borderRadius: "6px", fontWeight: "700", fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "5px" }}
                                                        >
                                                            💬 WhatsApp Seller
                                                        </a>
                                                    </div>
                                                </div>

                                                {/* Campus Meetup for outgoing/buyer view */}
                                                {(req.meeting_location || req.pickup_location) && (
                                                    <div style={{
                                                        background: "#eff6ff", border: "1px solid #93c5fd",
                                                        borderRadius: "8px", padding: "10px 12px", marginTop: "8px",
                                                        fontSize: "12px", color: "#1d4ed8", width: "100%"
                                                    }}>
                                                        <strong>🏛️ Your Scheduled Campus Meetup:</strong>
                                                        <div style={{ marginTop: "4px" }}>
                                                            📍 <strong>Location:</strong> {req.meeting_location || req.pickup_location}
                                                        </div>
                                                        {(req.meeting_time || req.meeting_time_window) && (
                                                            <div>⏰ <strong>Time:</strong> {req.meeting_time || req.meeting_time_window}</div>
                                                        )}
                                                        <div style={{ marginTop: "4px", fontSize: "11px", color: "#1e40af" }}>
                                                            ⚠️ Physical interaction restricted to Library/Office only during 9 AM – 5 PM college timings.
                                                        </div>
                                                    </div>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn-outline-small"
                                                    style={{ marginTop: "8px" }}
                                                    onClick={() => setSubTab("transactions")}
                                                >
                                                    Confirm Receipt in Exchanges →
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {/* EXCHANGES & TRANSACTIONS (DUAL CONFIRMATION HANDOVER PROTOCOL) */}
                    {subTab === "transactions" && (
                        <div className="transactions-list">
                            {transactions.length === 0 ? (
                                <div className="empty-state">
                                    <p>No active exchanges yet. Once a resource request is accepted, it will appear here for physical handover confirmation.</p>
                                </div>
                            ) : (
                                transactions.map((tx) => {
                                    const isOwner = Number(userId) === tx.owner_id;
                                    const isReceiver = Number(userId) === tx.receiver_id;
                                    const myConfirmation = isOwner ? tx.owner_confirmed : tx.receiver_confirmed;
                                    const otherRole = isOwner ? "Receiver" : "Owner";
                                    const otherName = isOwner ? tx.receiver_name : tx.owner_name;

                                    return (
                                        <div key={tx.transaction_id} className="tx-card">
                                            <div className="tx-header">
                                                <div>
                                                    <span className="tx-id">Exchange #{tx.transaction_id}</span>
                                                    <h3>{tx.resource_title}</h3>
                                                    <span className="badge type-badge">{tx.transaction_type}</span>
                                                    {tx.agreed_price != null && (tx.transaction_type === "Sell" || (tx.transaction_type === "Borrow" && Number(tx.agreed_price) > 0)) && (
                                                        <span className="price-tag">₹{Number(tx.agreed_price).toLocaleString("en-IN")}</span>
                                                    )}
                                                </div>
                                                <span className={`status-pill status-${(tx.transaction_status || "pending").toLowerCase()}`}>
                                                    {tx.transaction_status}
                                                </span>
                                            </div>

                                            {/* Stepper */}
                                            <div className="handover-stepper">
                                                <div className="step-item completed">
                                                    <span className="step-num">1</span>
                                                    <span>Request Accepted</span>
                                                </div>
                                                <div className={`step-item ${tx.transaction_status === "Completed" ? "completed" : "active"}`}>
                                                    <span className="step-num">2</span>
                                                    <span>Physical Handover</span>
                                                </div>
                                                <div className={`step-item ${tx.transaction_status === "Completed" ? "completed" : ""}`}>
                                                    <span className="step-num">3</span>
                                                    <span>Exchange Verified</span>
                                                </div>
                                            </div>

                                            {/* Dual Confirmation Status */}
                                            <div className="dual-confirm-box">
                                                <h4>Dual Handover Confirmation Protocol</h4>

                                                {/* Campus Restricted Meetup Reminder */}
                                                {(tx.meeting_location || tx.meeting_time) && (
                                                    <div style={{
                                                        background: "#fefce8", border: "1px solid #fde68a",
                                                        borderRadius: "8px", padding: "10px 12px", marginBottom: "12px",
                                                        fontSize: "12px", color: "#713f12"
                                                    }}>
                                                        <strong>🏛️ Physical Interaction Zone (Restricted to Campus Only):</strong>
                                                        <div style={{ marginTop: "4px" }}>
                                                            📍 {tx.meeting_location || "Near Central Library"} &nbsp;|&nbsp;
                                                            ⏰ {tx.meeting_time || "College Hours (9 AM – 5 PM)"}
                                                        </div>
                                                        <div style={{ marginTop: "3px", fontSize: "11px", color: "#92400e" }}>
                                                            ⚠️ Meet ONLY near Library or College Office, during 9 AM – 5 PM. No off-campus or after-hours handovers.
                                                        </div>
                                                    </div>
                                                )}

                                                <div className="confirm-grid">
                                                    <div className={`confirm-cell ${tx.owner_confirmed ? "confirmed" : "pending"}`}>
                                                        <span className="check-icon">{tx.owner_confirmed ? "✓" : "○"}</span>
                                                        <div>
                                                            <strong>Owner Handover: {tx.owner_name}</strong>
                                                            <p>{tx.owner_confirmed ? "Handover confirmed" : "Awaiting owner handover"}</p>
                                                        </div>
                                                    </div>

                                                    <div className={`confirm-cell ${tx.receiver_confirmed ? "confirmed" : "pending"}`}>
                                                        <span className="check-icon">{tx.receiver_confirmed ? "✓" : "○"}</span>
                                                        <div>
                                                            <strong>Receiver Receipt: {tx.receiver_name}</strong>
                                                            <p>{tx.receiver_confirmed ? "Receipt confirmed" : "Awaiting receiver receipt"}</p>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Handover Contact Phone for Both Parties */}
                                                {(tx.seller_phone || tx.owner_phone) && (
                                                    <div style={{
                                                        marginTop: "12px",
                                                        padding: "10px 14px",
                                                        background: "#ecfdf5",
                                                        border: "1px solid #10b981",
                                                        borderRadius: "8px",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "space-between",
                                                        flexWrap: "wrap",
                                                        gap: "10px"
                                                    }}>
                                                        <div>
                                                            <strong style={{ fontSize: "13px", color: "#065f46" }}>📞 Handover Contact Phone:</strong>
                                                            <span style={{ marginLeft: "8px", fontWeight: "800", color: "#047857", fontSize: "14px" }}>
                                                                {tx.seller_phone || tx.owner_phone}
                                                            </span>
                                                            <span style={{ fontSize: "11px", color: "#059669", marginLeft: "6px" }}>({tx.owner_name})</span>
                                                        </div>
                                                        <div style={{ display: "flex", gap: "6px" }}>
                                                            <a href={`tel:${tx.seller_phone || tx.owner_phone}`} style={{ textDecoration: "none", fontSize: "12px", fontWeight: "700", background: "#10b981", color: "#fff", padding: "4px 10px", borderRadius: "5px" }}>
                                                                📞 Call
                                                            </a>
                                                            <a href={`https://wa.me/91${(tx.seller_phone || tx.owner_phone).replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", fontSize: "12px", fontWeight: "700", background: "#25D366", color: "#fff", padding: "4px 10px", borderRadius: "5px" }}>
                                                                💬 WhatsApp
                                                            </a>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Actions */}
                                            <div className="tx-action-bar">
                                                {tx.transaction_status === "Pending" && (
                                                    <div>
                                                        {!myConfirmation ? (
                                                            <button
                                                                type="button"
                                                                className="btn-primary"
                                                                disabled={actionLoadingId === `tx-${tx.transaction_id}`}
                                                                onClick={() => handleConfirmTransaction(tx.transaction_id)}
                                                            >
                                                                {isOwner
                                                                    ? "I Have Handed Over This Item"
                                                                    : "I Have Inspected & Received This Item"}
                                                            </button>
                                                        ) : (
                                                            <div className="awaiting-other-badge">
                                                                ✓ You confirmed! Awaiting confirmation from {otherName} ({otherRole}).
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                {tx.transaction_status === "Completed" && (
                                                    <div className="tx-completed-footer">
                                                        {tx.transaction_type === "Borrow" ? (
                                                            <div className="tx-completed-status-badge" style={{ background: "#eff6ff", borderColor: "#93c5fd" }}>
                                                                <span className="completed-tag" style={{ background: "#dbeafe", color: "#1e40af" }}>
                                                                    🤝 Physical Handover Done & Item Borrowed (On Loan)
                                                                </span>
                                                                <span className="completed-subtext" style={{ color: "#1e3a8a" }}>
                                                                    Item is marked as <strong>Borrowed</strong> in Marketplace.
                                                                </span>
                                                                {isOwner && (
                                                                    <div style={{ marginTop: "8px" }}>
                                                                        <button
                                                                            type="button"
                                                                            style={{
                                                                                padding: "6px 14px",
                                                                                background: "#2563eb",
                                                                                color: "#ffffff",
                                                                                border: "none",
                                                                                borderRadius: "6px",
                                                                                fontWeight: "700",
                                                                                fontSize: "12px",
                                                                                cursor: "pointer",
                                                                                display: "inline-flex",
                                                                                alignItems: "center",
                                                                                gap: "5px"
                                                                            }}
                                                                            disabled={actionLoadingId === `return-${tx.transaction_id}`}
                                                                            onClick={() => handleReturnBorrowedItem(tx.resource_id, tx.transaction_id)}
                                                                        >
                                                                            {actionLoadingId === `return-${tx.transaction_id}` ? "Updating..." : "🔄 Confirm Item Returned (Make Available Again)"}
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div className="tx-completed-status-badge">
                                                                <span className="completed-tag">✓ Physical Interaction Done & Product Exchanged</span>
                                                                <span className="completed-subtext">Item status updated to <strong>Already Exchanged</strong> in Marketplace</span>
                                                            </div>
                                                        )}
                                                        {tx.user_rating ? (
                                                            <span className="rated-badge">Rated: {"★".repeat(tx.user_rating)}</span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="btn-secondary"
                                                                onClick={() => setRatingTx(tx)}
                                                            >
                                                                ★ Rate Experience with {otherName}
                                                            </button>
                                                        )}
                                                    </div>
                                                )}

                                                {tx.transaction_status === "Returned" && (
                                                    <div className="tx-completed-footer">
                                                        <div className="tx-completed-status-badge" style={{ background: "#f0fdf4", borderColor: "#86efac" }}>
                                                            <span className="completed-tag" style={{ background: "#dcfce7", color: "#166534" }}>✓ Borrowed Item Returned to Owner</span>
                                                            <span className="completed-subtext" style={{ color: "#14532d" }}>Item status is now <strong>Available</strong> again in the campus marketplace</span>
                                                        </div>
                                                        {tx.user_rating ? (
                                                            <span className="rated-badge">Rated: {"★".repeat(tx.user_rating)}</span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="btn-secondary"
                                                                onClick={() => setRatingTx(tx)}
                                                            >
                                                                ★ Rate Experience with {otherName}
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}
                </>
            )}

            {/* ACCEPT REQUEST & SHARE PHONE MODAL */}
            {acceptPhoneModal && (
                <div className="modal-backdrop">
                    <div className="modal-content" style={{ maxWidth: "460px" }}>
                        <div className="modal-header">
                            <h3>Accept Request & Share Phone</h3>
                            <button type="button" className="close-btn" onClick={() => setAcceptPhoneModal(null)}>✕</button>
                        </div>
                        <div style={{ marginTop: "10px" }}>
                            <p style={{ margin: "0 0 10px", fontSize: "14px", color: "#334155" }}>
                                You are accepting the request for <strong>"{acceptPhoneModal.request.resource_title}"</strong> from <strong>{acceptPhoneModal.request.requester_name}</strong>.
                            </p>
                            <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: "8px", padding: "12px", marginBottom: "14px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                                    <span style={{ fontSize: "16px" }}>📱</span>
                                    <strong style={{ fontSize: "13px", color: "#166534" }}>Share Your Contact Phone Number:</strong>
                                </div>
                                <p style={{ fontSize: "12px", color: "#15803d", margin: "0 0 8px" }}>
                                    This number will be sent to {acceptPhoneModal.request.requester_name} so they can Call/WhatsApp you to coordinate handover at the campus location.
                                </p>
                                <input
                                    type="tel"
                                    value={acceptPhoneModal.phone}
                                    onChange={(e) => setAcceptPhoneModal(prev => ({ ...prev, phone: e.target.value }))}
                                    placeholder="e.g. +91 9876543210"
                                    required
                                    style={{
                                        width: "100%",
                                        padding: "9px 12px",
                                        borderRadius: "6px",
                                        border: "1.5px solid #16a34a",
                                        fontSize: "15px",
                                        fontWeight: "700",
                                        color: "#14532d"
                                    }}
                                />
                            </div>
                        </div>

                        <div className="modal-actions">
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => setAcceptPhoneModal(null)}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="btn-success"
                                disabled={actionLoadingId === acceptPhoneModal.request.request_id || !acceptPhoneModal.phone?.trim()}
                                onClick={() => handleUpdateRequestStatus(acceptPhoneModal.request.request_id, "Accepted", acceptPhoneModal.phone)}
                            >
                                {actionLoadingId === acceptPhoneModal.request.request_id ? "Accepting..." : "✓ Confirm & Send Phone to Buyer"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* RATING MODAL */}
            {ratingTx && (
                <div className="modal-backdrop">
                    <div className="modal-content">
                        <h3>Rate Your Exchange Experience</h3>
                        <p>
                            Resource: <strong>{ratingTx.resource_title}</strong> with{" "}
                            <strong>{Number(userId) === ratingTx.owner_id ? ratingTx.receiver_name : ratingTx.owner_name}</strong>.
                        </p>

                        <form onSubmit={handleSubmitRating}>
                            <div className="rating-selector">
                                <span>Star Rating:</span>
                                <div className="stars-row">
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <button
                                            key={star}
                                            type="button"
                                            className={`star-btn ${star <= ratingStars ? "selected" : ""}`}
                                            onClick={() => setRatingStars(star)}
                                        >
                                            ★
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <label className="form-group full-width">
                                <span>Feedback / Comment</span>
                                <textarea
                                    value={ratingFeedback}
                                    onChange={(e) => setRatingFeedback(e.target.value)}
                                    placeholder="Was the item in the described condition? Was the handover on time?"
                                    rows="3"
                                />
                            </label>

                            <div className="modal-actions">
                                <button type="button" className="btn-secondary" onClick={() => setRatingTx(null)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn-primary" disabled={submittingRating}>
                                    {submittingRating ? "Submitting..." : "Submit Rating"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </section>
    );
}

export default RequestsAndExchanges;
