import { useEffect, useState } from "react";
import "./App.css";
import Navbar from "./components/Navbar";
import Marketplace from "./components/Marketplace";
import ShareResource from "./components/ShareResource";
import RequestsAndExchanges from "./components/RequestsAndExchanges";
import WantedBoard from "./components/WantedBoard";
import SustainabilityDashboard from "./components/SustainabilityDashboard";
import AuthModal from "./components/AuthModal";

const API_BASE = "http://localhost:5000/api";
const CUSTOM_STORAGE_KEY = "campus_uploaded_resources";

function getLocalCustomResources() {
    try {
        const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function saveLocalCustomResource(item) {
    try {
        const current = getLocalCustomResources();
        const updated = [item, ...current.filter(x => x.resource_id !== item.resource_id)];
        localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(updated.slice(0, 50)));
    } catch (e) {
        console.warn("Storage warning:", e);
    }
}

const SAMPLE_USERS = [
    { user_id: 1, full_name: "Rahul Sharma", email: "rahul.sharma@campus.edu", college_name: "Computer Science & Engg", role: "student" },
    { user_id: 2, full_name: "Priya Patel", email: "priya.patel@campus.edu", college_name: "Electronics & Communication", role: "student" },
    { user_id: 3, full_name: "Arun Kumar", email: "arun.kumar@campus.edu", college_name: "Mechanical Engineering", role: "student" },
    { user_id: 4, full_name: "Sneha Reddy", email: "sneha.reddy@campus.edu", college_name: "Civil Engineering", role: "student" }
];

const SAMPLE_RESOURCES = [
    {
        resource_id: 1,
        user_id: 1,
        title: "Data Structures & Algorithms in C++ (4th Edition)",
        description: "Well-preserved textbook with highlighted notes, perfect for 2nd and 3rd year CS students.",
        category: "Books",
        transaction_type: "Sell",
        original_price: 850.00,
        item_age_months: 10,
        working_condition: "Fully Working",
        physical_condition: "Good",
        seller_expected_price: 400.00,
        ai_recommended_price: 420.00,
        final_listing_price: 400.00,
        status: "Available",
        owner_name: "Rahul Sharma",
        owner_college: "Computer Science & Engg",
        pickup_location: "Near Central Library (Main Entrance)",
        verification_status: "Campus Verified",
        last_verified_at: new Date(Date.now() - 5 * 86400000).toISOString(),
        is_geotagged: true,
        media: []
    },
    {
        resource_id: 2,
        user_id: 1,
        title: "Arduino Uno R3 Starter Kit with Sensors",
        description: "Complete Arduino starter kit with breadboard, LEDs, ultrasonic sensor, and jumper wires. Used for one semester.",
        category: "Electronics",
        transaction_type: "Sell",
        original_price: 1600.00,
        item_age_months: 8,
        working_condition: "Fully Working",
        physical_condition: "Excellent",
        seller_expected_price: 900.00,
        ai_recommended_price: 950.00,
        final_listing_price: 900.00,
        status: "Available",
        owner_name: "Rahul Sharma",
        owner_college: "Computer Science & Engg",
        pickup_location: "Near Central Library",
        verification_status: "Campus Verified",
        last_verified_at: new Date(Date.now() - 10 * 86400000).toISOString(),
        is_geotagged: true,
        media: []
    },
    {
        resource_id: 3,
        user_id: 2,
        title: "Engineering Graphics Mini Drafter & Sheet Holder",
        description: "Accurate drafter in pristine condition. Donating to any 1st-year engineering student in need.",
        category: "Lab Equipment",
        transaction_type: "Donate",
        original_price: 650.00,
        item_age_months: 12,
        working_condition: "Fully Working",
        physical_condition: "Good",
        seller_expected_price: 0.00,
        ai_recommended_price: null,
        final_listing_price: 0.00,
        status: "Available",
        owner_name: "Priya Patel",
        owner_college: "Electronics & Communication",
        pickup_location: "Mechanical Dept Lobby",
        verification_status: "Campus Verified",
        last_verified_at: new Date(Date.now() - 12 * 86400000).toISOString(),
        is_geotagged: true,
        media: []
    },
    {
        resource_id: 4,
        user_id: 3,
        title: "Digital Multimeter DT-830D with Probes",
        description: "Handheld multimeter for electrical & electronics lab practicals. Available to borrow for project weeks.",
        category: "Components",
        transaction_type: "Borrow",
        original_price: 450.00,
        item_age_months: 6,
        working_condition: "Fully Working",
        physical_condition: "Good",
        seller_expected_price: 100.00,
        ai_recommended_price: null,
        final_listing_price: 0.00,
        status: "Available",
        owner_name: "Arun Kumar",
        owner_college: "Mechanical Engineering",
        pickup_location: "Near Central Library",
        verification_status: "Campus Verified",
        last_verified_at: new Date(Date.now() - 2 * 86400000).toISOString(),
        is_geotagged: true,
        media: []
    }
];

function App() {
    const [currentTab, setCurrentTab] = useState("marketplace"); // "marketplace" | "share" | "requests" | "wanted" | "sustainability"
    const [resources, setResources] = useState(() => {
        const local = getLocalCustomResources();
        if (local.length > 0) {
            const localIds = new Set(local.map(item => item.resource_id));
            return [...local, ...SAMPLE_RESOURCES.filter(s => !localIds.has(s.resource_id))];
        }
        return SAMPLE_RESOURCES;
    });
    const [users, setUsers] = useState(SAMPLE_USERS);
    const [activeUser, setActiveUser] = useState(() => {
        try {
            const saved = localStorage.getItem("campus_user");
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [loading, setLoading] = useState(false);
    const [serverConnected, setServerConnected] = useState(false);
    const [error, setError] = useState("");
    const [reuploadSourceItem, setReuploadSourceItem] = useState(null);

    // Fetch initial campus students
    const fetchUsers = async () => {
        try {
            const res = await fetch(`${API_BASE}/users`);
            if (res.ok) {
                const data = await res.json();
                const list = Array.isArray(data) && data.length > 0 ? data : SAMPLE_USERS;
                setUsers(list);

                if (activeUser?.user_id) {
                    const fresh = list.find(u => u.user_id === activeUser.user_id);
                    if (fresh) {
                        setActiveUser(fresh);
                        localStorage.setItem("campus_user", JSON.stringify(fresh));
                    }
                }
                setServerConnected(true);
            } else {
                setUsers(SAMPLE_USERS);
            }
        } catch {
            setUsers(SAMPLE_USERS);
        }
    };

    // Fetch all resources
    const fetchResources = async () => {
        const localCustom = getLocalCustomResources();
        try {
            setLoading(true);
            setError("");
            const res = await fetch(`${API_BASE}/resources`);
            if (!res.ok) {
                throw new Error("Backend server response not OK");
            }
            const data = await res.json();
            const list = Array.isArray(data) ? data : data.resources || [];
            if (list.length > 0) {
                const serverIds = new Set(list.map(r => r.resource_id));
                const validLocal = localCustom.filter(c => !serverIds.has(c.resource_id) && c.media && c.media.length > 0);
                const merged = [
                    ...list,
                    ...validLocal
                ];
                setResources(merged);
            } else {
                const customIds = new Set(localCustom.map(c => c.resource_id));
                const merged = [
                    ...localCustom,
                    ...SAMPLE_RESOURCES.filter(s => !customIds.has(s.resource_id))
                ];
                setResources(merged);
            }
            setServerConnected(true);
        } catch (err) {
            console.warn("Backend offline or unreachable, using demo & cached items:", err.message);
            const customIds = new Set(localCustom.map(c => c.resource_id));
            const merged = [
                ...localCustom,
                ...SAMPLE_RESOURCES.filter(s => !customIds.has(s.resource_id))
            ];
            setResources(merged);
            setServerConnected(false);
        } finally {
            setLoading(false);
        }
    };

    const handleResourceCreated = (createdResource) => {
        if (createdResource) {
            saveLocalCustomResource(createdResource);
            setResources(prev => [
                createdResource,
                ...prev.filter(r => r.resource_id !== createdResource.resource_id)
            ]);
        }
        fetchResources();
        setCurrentTab("marketplace");
    };

    useEffect(() => {
        fetchUsers();
        fetchResources();
    }, []);

    const handleLoginSuccess = (user) => {
        setActiveUser(user);
        fetchUsers();
        fetchResources();
    };

    const handleLogout = () => {
        localStorage.removeItem("campus_user");
        localStorage.removeItem("campus_token");
        setActiveUser(null);
        setCurrentTab("marketplace");
        setShowAuthModal(true);
    };

    const handleResourceUpdated = (updated) => {
        setResources(prev =>
            prev.map(r => r.resource_id === updated.resource_id ? { ...r, ...updated } : r)
        );
        saveLocalCustomResource(updated);
    };

    const handleResourceStatusChange = (resourceId, newStatus) => {
        if (!resourceId) return;
        const targetId = Number(resourceId);
        setResources(prev =>
            prev.map(r => Number(r.resource_id) === targetId ? { ...r, status: newStatus } : r)
        );

        try {
            const current = getLocalCustomResources();
            const idx = current.findIndex(r => Number(r.resource_id) === targetId);
            if (idx !== -1) {
                current[idx].status = newStatus;
                localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(current));
            }
        } catch (e) {
            console.warn("Storage update warning:", e);
        }

        const sampleMatch = SAMPLE_RESOURCES.find(s => Number(s.resource_id) === targetId);
        if (sampleMatch) {
            sampleMatch.status = newStatus;
        }
    };

    const handleResourceDeleted = (resourceId) => {
        setResources(prev => prev.filter(r => r.resource_id !== resourceId));
        try {
            const current = getLocalCustomResources();
            const filtered = current.filter(r => r.resource_id !== resourceId);
            localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(filtered));
        } catch (e) {}
    };

    const handleStartReupload = (item) => {
        setReuploadSourceItem(item);
        setCurrentTab("share");
    };

    return (
        <div className="app-container">
            {/* Top Navigation */}
            <Navbar
                currentTab={currentTab}
                setCurrentTab={setCurrentTab}
                activeUser={activeUser}
                setActiveUser={(u) => {
                    setActiveUser(u);
                    if (u) localStorage.setItem("campus_user", JSON.stringify(u));
                }}
                users={users}
                onUserCreated={fetchUsers}
                onOpenAuth={() => setShowAuthModal(true)}
                onLogout={handleLogout}
            />

            {/* Connection Status Pill */}
            <div className="connection-bar">
                {serverConnected ? (
                    <span className="conn-status conn-online">
                        <span className="conn-dot">●</span> Connected to Backend API (localhost:5000)
                    </span>
                ) : (
                    <span className="conn-status conn-demo">
                        <span className="conn-dot">●</span> Demo Mode Active (Showing sample campus resources. Start backend for live MySQL)
                    </span>
                )}
            </div>

            {/* Login Prompt Banner if visitor is not logged in */}
            {!activeUser && (
                <div className="login-banner-container">
                    <div className="login-prompt-banner">
                        <div className="login-prompt-content">
                            <span className="login-prompt-icon">🔐</span>
                            <div className="login-prompt-text">
                                <strong>Student Authentication Check: You are currently browsing as a visitor</strong>
                                <p>Please log in or register with your student email to post items, request resources, or manage campus exchanges.</p>
                            </div>
                            <button
                                type="button"
                                className="btn-primary login-prompt-btn"
                                onClick={() => setShowAuthModal(true)}
                            >
                                🔑 Student Sign In / Register
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Main Content Area */}
            <main className="main-content">
                {currentTab === "marketplace" && (
                    <Marketplace
                        resources={resources}
                        loading={loading}
                        error={error}
                        activeUser={activeUser}
                        onRefresh={fetchResources}
                        onGoToShare={() => {
                            if (!activeUser) {
                                setShowAuthModal(true);
                            } else {
                                setReuploadSourceItem(null);
                                setCurrentTab("share");
                            }
                        }}
                        onOpenAuth={() => setShowAuthModal(true)}
                        onResourceUpdated={handleResourceUpdated}
                        onResourceDeleted={handleResourceDeleted}
                        onStartReupload={handleStartReupload}
                    />
                )}

                {currentTab === "share" && (
                    activeUser ? (
                        <ShareResource
                            activeUser={activeUser}
                            onResourceCreated={handleResourceCreated}
                            reuploadItem={reuploadSourceItem}
                            onCancelReupload={() => setReuploadSourceItem(null)}
                            onResourceDeleted={handleResourceDeleted}
                        />
                    ) : (
                        <div className="auth-required-state">
                            <span className="auth-lock-icon">🔒</span>
                            <h3>Login Required to Share Items</h3>
                            <p>You need to be signed in as a verified student to list textbooks, electronics, or equipment.</p>
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={() => setShowAuthModal(true)}
                            >
                                🔑 Sign In / Register
                            </button>
                        </div>
                    )
                )}

                {currentTab === "requests" && (
                    activeUser ? (
                        <RequestsAndExchanges
                            activeUser={activeUser}
                            resources={resources}
                            onDataChanged={fetchResources}
                            onUpdateResourceStatus={handleResourceStatusChange}
                        />
                    ) : (
                        <div className="auth-required-state">
                            <span className="auth-lock-icon">🔒</span>
                            <h3>Login Required for Exchanges & Requests</h3>
                            <p>Sign in to view your incoming requests, outgoing requests, and handover confirmations.</p>
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={() => setShowAuthModal(true)}
                            >
                                🔑 Sign In / Register
                            </button>
                        </div>
                    )
                )}

                {currentTab === "wanted" && (
                    <WantedBoard
                        activeUser={activeUser}
                        onOpenAuth={() => setShowAuthModal(true)}
                    />
                )}

                {currentTab === "sustainability" && (
                    <SustainabilityDashboard />
                )}
            </main>

            {/* Campus Sustainability Footer */}
            <footer className="app-footer">
                <div className="footer-content">
                    <div className="footer-col">
                        <h4>CampusReuse Platform</h4>
                        <p>Sustainable campus resource sharing, reuse, and exchange platform for students and faculties.</p>
                    </div>
                    <div className="footer-col">
                        <h4>Features</h4>
                        <p>• Privacy-Preserving GPS Geofencing</p>
                        <p>• 30-Day Automated Quality Reverification</p>
                        <p>• Dual-Confirmation Handover Protocol</p>
                        <p>• Dynamic Clearances & Impact Analytics</p>
                    </div>
                    <div className="footer-col">
                        <h4>Student Session</h4>
                        {activeUser ? (
                            <>
                                <p>Signed in as: <strong>{activeUser.full_name}</strong> ({activeUser.college_name || "Campus Student"})</p>
                                <p className="text-muted">Email: {activeUser.email}</p>
                                <button type="button" className="btn-link" onClick={handleLogout} style={{ color: "#f87171" }}>
                                    Sign Out
                                </button>
                            </>
                        ) : (
                            <>
                                <p>Currently: <em>Not signed in (Visitor)</em></p>
                                <button type="button" className="btn-link" onClick={() => setShowAuthModal(true)} style={{ color: "#4ade80" }}>
                                    Sign In / Register
                                </button>
                            </>
                        )}
                    </div>
                </div>
                <div className="footer-bottom">
                    <p>© 2026 Campus Resource Sharing and Reuse Platform &bull; Built with React + Express + MySQL</p>
                </div>
            </footer>

            {/* Authentication Modal */}
            <AuthModal
                isOpen={showAuthModal}
                onClose={() => setShowAuthModal(false)}
                onLoginSuccess={handleLoginSuccess}
                existingUsers={users}
            />
        </div>
    );
}

export default App;
