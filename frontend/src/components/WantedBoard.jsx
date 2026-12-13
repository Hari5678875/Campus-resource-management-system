import { useEffect, useState } from "react";

const API_BASE = "http://localhost:5000/api";

const SAMPLE_WANTED = [
    {
        wanted_id: 1,
        user_id: 2,
        title: "Casio FX-991EX ClassWiz Scientific Calculator",
        category: "Electronics",
        max_budget: 600,
        description: "Need a scientific calculator for upcoming semester exam practicals. Willing to buy or borrow for a week.",
        full_name: "Priya Patel",
        created_at: new Date(Date.now() - 3600000 * 24).toISOString()
    },
    {
        wanted_id: 2,
        user_id: 4,
        title: "Signals and Systems (2nd Edition) by Alan V. Oppenheim",
        category: "Books",
        max_budget: 350,
        description: "Required for ECE 4th semester course. Any condition with intact pages is fine.",
        full_name: "Sneha Reddy",
        created_at: new Date(Date.now() - 3600000 * 48).toISOString()
    }
];

function WantedBoard({ activeUser, onOpenAuth }) {
    const [wantedItems, setWantedItems] = useState(SAMPLE_WANTED);
    const [loading, setLoading] = useState(false);
    const [showForm, setShowForm] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [message, setMessage] = useState("");

    const [newTitle, setNewTitle] = useState("");
    const [newCategory, setNewCategory] = useState("Books");
    const [newMaxBudget, setNewMaxBudget] = useState("");
    const [newDescription, setNewDescription] = useState("");

    const userId = activeUser?.user_id || null;

    const fetchWantedItems = async () => {
        try {
            setLoading(true);
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/wanted-items`, {
                headers: token ? { "Authorization": `Bearer ${token}` } : {}
            });
            if (res.ok) {
                const data = await res.json();
                const list = Array.isArray(data) && data.length > 0 ? data : SAMPLE_WANTED;
                setWantedItems(list);
            } else {
                setWantedItems(SAMPLE_WANTED);
            }
        } catch {
            setWantedItems(SAMPLE_WANTED);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchWantedItems();
    }, []);

    const handleCreateWanted = async (e) => {
        e.preventDefault();
        if (!newTitle.trim()) return;

        try {
            setSubmitting(true);
            setMessage("");

            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/wanted-items`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    user_id: userId,
                    title: newTitle.trim(),
                    category: newCategory,
                    max_budget: newMaxBudget ? Number(newMaxBudget) : null,
                    description: newDescription.trim()
                })
            });

            if (!res.ok) throw new Error("Backend offline or request failed");

            setMessage("Wanted request posted! We'll alert you when a matching campus item is shared.");
            setNewTitle("");
            setNewMaxBudget("");
            setNewDescription("");
            setShowForm(false);
            fetchWantedItems();
        } catch {
            // Local simulation in demo mode
            const newItem = {
                wanted_id: Date.now(),
                user_id: userId,
                title: newTitle.trim(),
                category: newCategory,
                max_budget: newMaxBudget ? Number(newMaxBudget) : null,
                description: newDescription.trim(),
                full_name: activeUser?.full_name || "You",
                created_at: new Date().toISOString()
            };
            setWantedItems(prev => [newItem, ...prev]);
            setMessage("Wanted item posted successfully! (Demo Mode simulation)");
            setNewTitle("");
            setNewMaxBudget("");
            setNewDescription("");
            setShowForm(false);
        } finally {
            setSubmitting(false);
        }
    };

    const handleMarkFulfilled = async (wantedId) => {
        try {
            const token = localStorage.getItem("campus_token");
            await fetch(`${API_BASE}/wanted-items/${wantedId}/status`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ status: "Fulfilled" })
            });
        } catch {
            // ignore
        }
        setWantedItems(prev => prev.filter(i => i.wanted_id !== wantedId));
        setMessage("Marked item as fulfilled!");
    };

    return (
        <section className="wanted-container">
            <div className="section-header-row">
                <div>
                    <h2>Campus Wanted Board</h2>
                    <p>
                        Can't find what you need? Post a request with your budget to let campus peers know what you are looking for.
                    </p>
                </div>
                <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                        if (!activeUser && onOpenAuth) {
                            onOpenAuth();
                        } else {
                            setShowForm(!showForm);
                        }
                    }}
                >
                    {showForm ? "Cancel" : "+ Post a Request"}
                </button>
            </div>

            {message && <div className="toast-banner">{message}</div>}

            {showForm && (
                <div className="wanted-form-card">
                    <h3>Request an Item from the Campus Community</h3>
                    <form onSubmit={handleCreateWanted}>
                        <div className="form-grid">
                            <label className="form-group full-width">
                                <span>What do you need? *</span>
                                <input
                                    type="text"
                                    value={newTitle}
                                    onChange={(e) => setNewTitle(e.target.value)}
                                    placeholder="e.g. Casio FX-991EX Scientific Calculator or Signals & Systems Textbook"
                                    required
                                />
                            </label>

                            <label className="form-group">
                                <span>Category *</span>
                                <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                                    <option value="Books">Books</option>
                                    <option value="Notes">Notes</option>
                                    <option value="Electronics">Electronics</option>
                                    <option value="Lab Equipment">Lab Equipment</option>
                                    <option value="Components">Components</option>
                                    <option value="Other">Other</option>
                                </select>
                            </label>

                            <label className="form-group">
                                <span>Maximum Budget (₹)</span>
                                <input
                                    type="number"
                                    value={newMaxBudget}
                                    onChange={(e) => setNewMaxBudget(e.target.value)}
                                    placeholder="e.g. 500 (or leave blank if flexible / borrow)"
                                />
                            </label>

                            <label className="form-group full-width">
                                <span>Details / Urgency</span>
                                <textarea
                                    value={newDescription}
                                    onChange={(e) => setNewDescription(e.target.value)}
                                    placeholder="Specify semester, edition, borrow vs buy preference, or return deadline..."
                                    rows="2"
                                />
                            </label>
                        </div>

                        <div className="form-actions">
                            <button type="submit" className="btn-primary" disabled={submitting}>
                                {submitting ? "Posting..." : "Publish to Wanted Board"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {loading ? (
                <div className="loading-spinner">Loading wanted board...</div>
            ) : wantedItems.length === 0 ? (
                <div className="empty-state">
                    <p>No active wanted requests. Be the first to post!</p>
                </div>
            ) : (
                <div className="wanted-grid">
                    {wantedItems.map((item) => (
                        <div key={item.wanted_id} className="wanted-card">
                            <div className="wanted-card-header">
                                <span className="badge category-badge">{item.category}</span>
                                <span className="text-muted">
                                    {new Date(item.created_at).toLocaleDateString()}
                                </span>
                            </div>
                            <h3>{item.title}</h3>
                            {item.max_budget != null && (
                                <div style={{ fontSize: "13px", fontWeight: "700", color: "#166534", margin: "4px 0" }}>
                                    Target Budget: ₹{Number(item.max_budget).toLocaleString("en-IN")}
                                </div>
                            )}
                            {item.description && <p className="wanted-desc">{item.description}</p>}
                            <div className="wanted-footer">
                                <span className="requester-tag">
                                    Posted by: <strong>{item.full_name || "Campus Student"}</strong>
                                </span>
                                {Number(userId) === item.user_id && (
                                    <button
                                        type="button"
                                        className="btn-outline-small"
                                        onClick={() => handleMarkFulfilled(item.wanted_id)}
                                    >
                                        Mark as Fulfilled
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

export default WantedBoard;
