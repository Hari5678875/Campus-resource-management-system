import { useState } from "react";

const API_BASE = "http://localhost:5000/api";

function AuthModal({ isOpen, onClose, onLoginSuccess, existingUsers = [] }) {
    const [mode, setMode] = useState("login"); // "login" | "register"
    const [email, setEmail] = useState("");
    const [fullName, setFullName] = useState("");
    const [collegeName, setCollegeName] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");

    if (!isOpen) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMsg("");

        if (!email.trim()) {
            setErrorMsg("Campus email is required");
            return;
        }

        if (!password) {
            setErrorMsg("Password is required");
            return;
        }

        if (mode === "register") {
            if (!fullName.trim()) {
                setErrorMsg("Full name is required to register");
                return;
            }
            if (password.length < 6) {
                setErrorMsg("Password must be at least 6 characters long");
                return;
            }
        }

        setLoading(true);

        try {
            const endpoint = mode === "register" ? `${API_BASE}/users/register` : `${API_BASE}/users/login`;
            const payload = mode === "register"
                ? {
                    full_name: fullName.trim(),
                    email: email.trim().toLowerCase(),
                    password: password,
                    college_name: collegeName.trim() || undefined,
                    phone_number: phoneNumber.trim() || undefined
                }
                : {
                    email: email.trim().toLowerCase(),
                    password: password
                };

            const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.message || (mode === "register" ? "Registration failed" : "Login failed"));
            }

            if (data.token && data.user) {
                // Store JWT token and user profile securely
                localStorage.setItem("campus_token", data.token);
                localStorage.setItem("campus_user", JSON.stringify(data.user));
                onLoginSuccess(data.user);
                onClose();
            } else {
                throw new Error("Invalid response from authentication server");
            }
        } catch (err) {
            // Display strict server authentication error - NEVER bypass or create fake session
            setErrorMsg(err.message);
        } finally {
            setLoading(false);
        }
    };

    // Quick select helper for existing demo students - authenticates with demo credentials
    const handleQuickSelect = async (user) => {
        setErrorMsg("");
        setLoading(true);
        try {
            // Attempt standard login with seed password
            const res = await fetch(`${API_BASE}/users/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: user.email,
                    password: "password123"
                })
            });

            const data = await res.json();
            if (res.ok && data.token) {
                localStorage.setItem("campus_token", data.token);
                localStorage.setItem("campus_user", JSON.stringify(data.user));
                onLoginSuccess(data.user);
                onClose();
            } else {
                // Auto-fill form and ask user to enter their password
                setEmail(user.email);
                setPassword("");
                setMode("login");
                setErrorMsg(`Selected ${user.full_name}. Please enter your password to sign in.`);
            }
        } catch (err) {
            setErrorMsg("Authentication server error: " + err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="modal-backdrop">
            <div className="modal-content auth-modal-card">
                <div className="modal-header">
                    <div className="auth-brand-head">
                        <span className="brand-leaf">♻</span>
                        <div>
                            <h3>{mode === "login" ? "Student Login" : "Register Campus Student"}</h3>
                            <p className="auth-sub-desc">Verified Student-to-Student Exchange Platform</p>
                        </div>
                    </div>
                    <button type="button" className="close-btn" onClick={onClose} title="Close">✕</button>
                </div>

                {/* Tab Switcher */}
                <div className="auth-tabs">
                    <button
                        type="button"
                        className={`auth-tab-btn ${mode === "login" ? "active" : ""}`}
                        onClick={() => { setMode("login"); setErrorMsg(""); }}
                    >
                        Sign In
                    </button>
                    <button
                        type="button"
                        className={`auth-tab-btn ${mode === "register" ? "active" : ""}`}
                        onClick={() => { setMode("register"); setErrorMsg(""); }}
                    >
                        New Student Sign Up
                    </button>
                </div>

                {errorMsg && <div className="error-alert" style={{ margin: "12px 0" }}>{errorMsg}</div>}

                <form onSubmit={handleSubmit} className="auth-form">
                    {mode === "register" && (
                        <label className="form-group full-width">
                            <span>Full Name *</span>
                            <input
                                type="text"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder="e.g. Rahul Sharma"
                                required
                            />
                        </label>
                    )}

                    <label className="form-group full-width">
                        <span>Campus Email ID *</span>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="e.g. rahul.sharma@campus.edu or student@nie.ac.in"
                            required
                        />
                    </label>

                    {mode === "register" && (
                        <>
                            <label className="form-group full-width">
                                <span>College / Department</span>
                                <input
                                    type="text"
                                    value={collegeName}
                                    onChange={(e) => setCollegeName(e.target.value)}
                                    placeholder="e.g. The National Institute of Engineering, CSE"
                                />
                            </label>

                            <label className="form-group full-width">
                                <span>Phone Number (for Handover SMS / WhatsApp)</span>
                                <input
                                    type="tel"
                                    value={phoneNumber}
                                    onChange={(e) => setPhoneNumber(e.target.value)}
                                    placeholder="e.g. 9876543210"
                                />
                            </label>
                        </>
                    )}

                    <label className="form-group full-width">
                        <span>Password *</span>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder={mode === "register" ? "Min 6 characters" : "Enter your account password (default: password123)"}
                            required
                        />
                    </label>

                    <div className="modal-actions" style={{ marginTop: "16px" }}>
                        <button type="button" className="btn-secondary" onClick={onClose} disabled={loading}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-primary" disabled={loading}>
                            {loading ? "Authenticating..." : (mode === "login" ? "Sign In to Campus Share" : "Complete Registration")}
                        </button>
                    </div>
                </form>

                {/* Quick 1-click login for demo campus students */}
                {existingUsers.length > 0 && (
                    <div className="quick-switch-section">
                        <div className="quick-switch-divider">
                            <span>OR 1-CLICK AUTHENTICATE CAMPUS ACCOUNT (Demo: password123)</span>
                        </div>
                        <div className="quick-user-list">
                            {existingUsers.slice(0, 5).map(u => (
                                <button
                                    key={u.user_id}
                                    type="button"
                                    className="quick-user-chip"
                                    onClick={() => handleQuickSelect(u)}
                                    title={`Log in as ${u.full_name} (${u.email})`}
                                    disabled={loading}
                                >
                                    <span className="chip-avatar">{u.full_name.charAt(0)}</span>
                                    <div className="chip-info">
                                        <strong>{u.full_name}</strong>
                                        <span>{u.college_name || "Student"}</span>
                                    </div>
                                    <span className="chip-arrow">→</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default AuthModal;
