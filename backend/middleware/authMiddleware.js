const jwt = require("jsonwebtoken");
const db = require("../config/db");

const JWT_SECRET = process.env.JWT_SECRET || "campus_share_jwt_secret_2026_super_secure_key_nie";

// Required authentication middleware
const requireAuth = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "Authentication required. Please log in with your campus account."
            });
        }

        const token = authHeader.split(" ")[1];
        if (!token) {
            return res.status(401).json({ message: "Invalid authorization token format." });
        }

        let decoded;
        try {
            decoded = jwt.verify(token, JWT_SECRET);
        } catch (jwtErr) {
            if (jwtErr.name === "TokenExpiredError") {
                return res.status(401).json({ message: "Session expired. Please log in again." });
            }
            return res.status(401).json({ message: "Invalid authorization token." });
        }

        const [users] = await db.query(
            "SELECT user_id, full_name, email, college_name, role, phone_number FROM users WHERE user_id = ?",
            [decoded.user_id]
        );

        if (users.length === 0) {
            return res.status(401).json({ message: "User account no longer exists." });
        }

        req.user = users[0];
        next();
    } catch (error) {
        console.error("Auth middleware error:", error);
        return res.status(500).json({ message: "Internal authentication error." });
    }
};

// Optional authentication middleware (attaches user if token exists, proceeds regardless)
const optionalAuth = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith("Bearer ")) {
            const token = authHeader.split(" ")[1];
            if (token) {
                try {
                    const decoded = jwt.verify(token, JWT_SECRET);
                    const [users] = await db.query(
                        "SELECT user_id, full_name, email, college_name, role, phone_number FROM users WHERE user_id = ?",
                        [decoded.user_id]
                    );
                    if (users.length > 0) {
                        req.user = users[0];
                    }
                } catch (ignore) {
                    // Token invalid/expired; proceed as unauthenticated guest
                }
            }
        }
        next();
    } catch (error) {
        next();
    }
};

// Admin-only middleware
const requireAdmin = (req, res, next) => {
    if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({ message: "Access denied. Campus administrator privileges required." });
    }
    next();
};

module.exports = {
    requireAuth,
    optionalAuth,
    requireAdmin
};
