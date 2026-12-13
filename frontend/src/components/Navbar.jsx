import { useEffect, useState } from "react";

const API_BASE = "http://localhost:5000/api";

function Navbar({ currentTab, setCurrentTab, activeUser, setActiveUser, users, onUserCreated, onOpenAuth, onLogout }) {
    const [notifications, setNotifications] = useState([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [showNotifMenu, setShowNotifMenu] = useState(false);

    const fetchNotifications = async () => {
        if (!activeUser?.user_id) return;
        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/notifications/${activeUser.user_id}`, {
                headers: token ? { "Authorization": `Bearer ${token}` } : {}
            });
            if (res.ok) {
                const data = await res.json();
                setNotifications(data.notifications || []);
                setUnreadCount(data.unread_count || 0);
            }
        } catch (err) {
            console.warn("Notifications fetch notice:", err.message);
        }
    };

    useEffect(() => {
        fetchNotifications();
        const interval = setInterval(fetchNotifications, 15000);
        return () => clearInterval(interval);
    }, [activeUser?.user_id]);

    const handleMarkAllRead = async () => {
        if (!activeUser?.user_id) return;
        try {
            const token = localStorage.getItem("campus_token");
            await fetch(`${API_BASE}/notifications/user/${activeUser.user_id}/read-all`, {
                method: "PUT",
                headers: token ? { "Authorization": `Bearer ${token}` } : {}
            });
            setUnreadCount(0);
            setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
        } catch (err) {
            console.error("Failed to mark all read:", err);
        }
    };

    return (
        <header className="navbar-header">
            <div className="nav-brand" onClick={() => setCurrentTab("marketplace")} style={{ cursor: "pointer" }}>
                <span className="brand-leaf">♻</span>
                <div className="brand-text">
                    <span className="brand-title">CampusReuse</span>
                    <span className="brand-sub">Resource Sharing & Exchange</span>
                </div>
            </div>

            <nav className="nav-links">
                <button
                    type="button"
                    className={`nav-btn ${currentTab === "marketplace" ? "active" : ""}`}
                    onClick={() => setCurrentTab("marketplace")}
                >
                    Marketplace
                </button>
                <button
                    type="button"
                    className={`nav-btn ${currentTab === "share" ? "active" : ""}`}
                    onClick={() => {
                        if (!activeUser && onOpenAuth) {
                            onOpenAuth();
                        } else {
                            setCurrentTab("share");
                        }
                    }}
                >
                    + Share Item
                </button>
                <button
                    type="button"
                    className={`nav-btn ${currentTab === "requests" ? "active" : ""}`}
                    onClick={() => {
                        if (!activeUser && onOpenAuth) {
                            onOpenAuth();
                        } else {
                            setCurrentTab("requests");
                        }
                    }}
                >
                    Exchanges & Requests
                </button>
                <button
                    type="button"
                    className={`nav-btn ${currentTab === "wanted" ? "active" : ""}`}
                    onClick={() => {
                        if (!activeUser && onOpenAuth) {
                            onOpenAuth();
                        } else {
                            setCurrentTab("wanted");
                        }
                    }}
                >
                    Wanted Board
                </button>
                <button
                    type="button"
                    className={`nav-btn ${currentTab === "sustainability" ? "active" : ""}`}
                    onClick={() => setCurrentTab("sustainability")}
                    style={{ color: currentTab === "sustainability" ? "#16a34a" : undefined }}
                >
                    🌱 Sustainability Impact
                </button>
            </nav>

            <div className="nav-user-actions">
                {activeUser ? (
                    <>
                        {/* Notifications Bell */}
                        <div className="notif-wrapper">
                            <button
                                type="button"
                                className="notif-bell-btn"
                                onClick={() => setShowNotifMenu(!showNotifMenu)}
                                title="Notifications"
                            >
                                🔔
                                {unreadCount > 0 && <span className="notif-counter">{unreadCount}</span>}
                            </button>

                            {showNotifMenu && (
                                <div className="notif-dropdown">
                                    <div className="notif-drop-header">
                                        <strong>Notifications</strong>
                                        {unreadCount > 0 && (
                                            <button type="button" className="btn-link" onClick={handleMarkAllRead}>
                                                Mark all read
                                            </button>
                                        )}
                                    </div>
                                    <div className="notif-items-list">
                                        {notifications.length === 0 ? (
                                            <p className="no-notifs">No notifications yet.</p>
                                        ) : (
                                            notifications.slice(0, 10).map((n) => (
                                                <div key={n.notification_id} className={`notif-entry ${n.is_read ? "" : "unread"}`}>
                                                    <strong>{n.title}</strong>
                                                    <p>{n.message}</p>
                                                    <span className="notif-time">
                                                        {new Date(n.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                                    </span>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Active Student Profile Pill */}
                        <div className="active-user-pill" style={{ display: "flex", alignItems: "center", gap: "8px", padding: "6px 12px", background: "#f1f5f9", borderRadius: "20px" }}>
                            <span className="user-avatar" style={{ background: "#16a34a", color: "#fff", width: "28px", height: "28px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: "700", fontSize: "13px" }}>
                                {activeUser?.full_name?.charAt(0) || "U"}
                            </span>
                            <div className="user-meta" style={{ display: "flex", flexDirection: "column" }}>
                                <strong style={{ fontSize: "12px", color: "#0f172a" }}>{activeUser?.full_name}</strong>
                                <span style={{ fontSize: "10px", color: "#64748b" }}>{activeUser?.college_name || "Verified Student"}</span>
                            </div>
                        </div>

                        {/* Sign Out Button */}
                        <button
                            type="button"
                            className="btn-logout"
                            onClick={onLogout}
                            title="Sign out of current account"
                        >
                            Sign Out
                        </button>
                    </>
                ) : (
                    <div className="nav-auth-buttons">
                        <button
                            type="button"
                            className="nav-btn-signin"
                            onClick={onOpenAuth}
                        >
                            🔑 Student Sign In / Register
                        </button>
                    </div>
                )}
            </div>
        </header>
    );
}

export default Navbar;
