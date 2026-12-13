const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/authMiddleware");

const {
    register,
    login,
    getMe,
    updateProfile,
    getUsers,
    getUserById,
    createUser,
    loginOrSwitchUser
} = require("../controllers/userController");

// Public authentication routes
router.post("/register", register);
router.post("/login", login);
router.post("/", createUser); // legacy alias

// Protected user routes
router.get("/me", requireAuth, getMe);
router.put("/profile", requireAuth, updateProfile);

// Public directory & profile routes
router.get("/", getUsers);
router.get("/:id", getUserById);

module.exports = router;
