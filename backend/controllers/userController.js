const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "campus_share_jwt_secret_2026_super_secure_key_nie";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

// In-memory rate limiting map for login attempts: key -> { count, firstAttempt }
const loginAttemptTracker = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function checkRateLimit(key) {
    const now = Date.now();
    const record = loginAttemptTracker.get(key);
    if (!record) return { allowed: true };

    if (now - record.firstAttempt > RATE_LIMIT_WINDOW_MS) {
        loginAttemptTracker.delete(key);
        return { allowed: true };
    }

    if (record.count >= MAX_LOGIN_ATTEMPTS) {
        const remainingMinutes = Math.ceil((RATE_LIMIT_WINDOW_MS - (now - record.firstAttempt)) / 60000);
        return {
            allowed: false,
            message: `Too many failed login attempts. Account temporarily locked for safety. Please try again in ${remainingMinutes} minute(s).`
        };
    }

    return { allowed: true };
}

function recordFailedAttempt(key) {
    const now = Date.now();
    const record = loginAttemptTracker.get(key);
    if (!record || (now - record.firstAttempt > RATE_LIMIT_WINDOW_MS)) {
        loginAttemptTracker.set(key, { count: 1, firstAttempt: now });
    } else {
        record.count += 1;
    }
}

function clearRateLimit(key) {
    loginAttemptTracker.delete(key);
}

// Generate JWT Helper
function generateToken(user) {
    return jwt.sign(
        {
            user_id: user.user_id,
            email: user.email,
            role: user.role || "student"
        },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );
}

// Register a new student account
const register = async (req, res) => {
    try {
        const { full_name, email, password, college_name, phone_number } = req.body;

        if (!full_name || !full_name.trim()) {
            return res.status(400).json({ message: "Full name is required." });
        }

        if (!email || !email.trim()) {
            return res.status(400).json({ message: "Campus email is required." });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Email format validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(normalizedEmail)) {
            return res.status(400).json({ message: "Please provide a valid email format." });
        }

        // Password strength validation
        if (!password || password.length < 6) {
            return res.status(400).json({ message: "Password must be at least 6 characters long." });
        }

        // Check for existing user
        const [existing] = await db.query("SELECT user_id FROM users WHERE email = ?", [normalizedEmail]);
        if (existing.length > 0) {
            return res.status(409).json({ message: "An account with this campus email already exists. Please log in." });
        }

        // Hash password securely
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        const safeCollege = college_name ? college_name.trim() : "The National Institute of Engineering";
        const safePhone = phone_number ? phone_number.trim() : null;

        const [result] = await db.query(
            `INSERT INTO users (full_name, email, password, college_name, phone_number, role)
             VALUES (?, ?, ?, ?, ?, 'student')`,
            [full_name.trim(), normalizedEmail, hashedPassword, safeCollege, safePhone]
        );

        const newUser = {
            user_id: result.insertId,
            full_name: full_name.trim(),
            email: normalizedEmail,
            college_name: safeCollege,
            phone_number: safePhone,
            role: "student"
        };

        const token = generateToken(newUser);

        res.status(201).json({
            message: "Student account registered successfully!",
            user: newUser,
            token
        });
    } catch (error) {
        console.error("Register error:", error);
        res.status(500).json({ message: "Registration failed. " + error.message });
    }
};

// Secure student login
const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !email.trim()) {
            return res.status(400).json({ message: "Email is required." });
        }

        if (!password) {
            return res.status(400).json({ message: "Password is required." });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const clientIp = req.ip || req.connection.remoteAddress || "local";
        const rateLimitKey = `${clientIp}_${normalizedEmail}`;

        // Rate limit check
        const rateCheck = checkRateLimit(rateLimitKey);
        if (!rateCheck.allowed) {
            return res.status(429).json({ message: rateCheck.message });
        }

        const [users] = await db.query(
            "SELECT user_id, full_name, email, password, college_name, phone_number, role FROM users WHERE email = ?",
            [normalizedEmail]
        );

        if (users.length === 0) {
            recordFailedAttempt(rateLimitKey);
            return res.status(401).json({ message: "Invalid email or password." });
        }

        const user = users[0];

        // Handle existing legacy demo seed accounts without passwords
        let isMatch = false;
        if (!user.password) {
            // If legacy user without password, allow standard default password 'password123' and auto-hash it
            if (password === "password123") {
                isMatch = true;
                const newHash = await bcrypt.hash("password123", 10);
                await db.query("UPDATE users SET password = ? WHERE user_id = ?", [newHash, user.user_id]);
            }
        } else {
            isMatch = await bcrypt.compare(password, user.password);
        }

        if (!isMatch) {
            recordFailedAttempt(rateLimitKey);
            return res.status(401).json({ message: "Invalid email or password." });
        }

        // Login successful: clear rate limits
        clearRateLimit(rateLimitKey);

        const safeUser = {
            user_id: user.user_id,
            full_name: user.full_name,
            email: user.email,
            college_name: user.college_name,
            phone_number: user.phone_number,
            role: user.role
        };

        const token = generateToken(safeUser);

        res.json({
            message: "Logged in successfully!",
            user: safeUser,
            token
        });
    } catch (error) {
        console.error("Login error:", error);
        res.status(500).json({ message: "Login failed: " + error.message });
    }
};

// Get current authenticated student profile
const getMe = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: "Not authenticated" });
        }

        const [ratings] = await db.query(
            "SELECT AVG(rating) AS avg_rating, COUNT(*) AS total_reviews FROM ratings WHERE reviewed_user_id = ?",
            [req.user.user_id]
        );

        const user = {
            ...req.user,
            average_rating: ratings[0]?.avg_rating ? Number(ratings[0].avg_rating).toFixed(1) : null,
            total_reviews: ratings[0]?.total_reviews || 0
        };

        res.json(user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Update profile (Protected)
const updateProfile = async (req, res) => {
    try {
        const userId = req.user.user_id;
        const { full_name, college_name, phone_number, password } = req.body;

        let passwordUpdateSql = "";
        let params = [
            full_name ? full_name.trim() : req.user.full_name,
            college_name ? college_name.trim() : req.user.college_name,
            phone_number !== undefined ? (phone_number ? phone_number.trim() : null) : req.user.phone_number
        ];

        if (password && password.length >= 6) {
            const hashed = await bcrypt.hash(password, 10);
            passwordUpdateSql = ", password = ?";
            params.push(hashed);
        }

        params.push(userId);

        await db.query(
            `UPDATE users SET
                full_name = ?,
                college_name = ?,
                phone_number = ?
                ${passwordUpdateSql}
             WHERE user_id = ?`,
            params
        );

        const [updatedUsers] = await db.query(
            "SELECT user_id, full_name, email, college_name, phone_number, role FROM users WHERE user_id = ?",
            [userId]
        );

        res.json({
            message: "Profile updated successfully!",
            user: updatedUsers[0]
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get all public users (for switcher or directory, without exposing password)
const getUsers = async (req, res) => {
    try {
        const [users] = await db.query(
            "SELECT user_id, full_name, email, college_name, phone_number, role, created_at FROM users ORDER BY user_id ASC"
        );
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Get single user by ID
const getUserById = async (req, res) => {
    try {
        const { id } = req.params;

        const [users] = await db.query(
            "SELECT user_id, full_name, email, college_name, phone_number, role, created_at FROM users WHERE user_id = ?",
            [id]
        );

        if (users.length === 0) {
            return res.status(404).json({ message: "User not found" });
        }

        const [ratings] = await db.query(
            "SELECT AVG(rating) AS avg_rating, COUNT(*) AS total_reviews FROM ratings WHERE reviewed_user_id = ?",
            [id]
        );

        const user = users[0];
        user.average_rating = ratings[0].avg_rating ? Number(ratings[0].avg_rating).toFixed(1) : null;
        user.total_reviews = ratings[0].total_reviews || 0;

        res.json(user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Legacy alias for existing tests
const createUser = register;
const loginOrSwitchUser = login;
const updateUser = updateProfile;

module.exports = {
    register,
    login,
    getMe,
    updateProfile,
    getUsers,
    getUserById,
    createUser,
    loginOrSwitchUser,
    updateUser
};
