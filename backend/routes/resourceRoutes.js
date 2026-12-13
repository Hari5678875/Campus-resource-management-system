const express = require("express");
const router = express.Router();
const { requireAuth, optionalAuth } = require("../middleware/authMiddleware");

const {
    getResources,
    getResourceById,
    getUserResources,
    getVerificationChallenge,
    predictAIPrice,
    createResource,
    updateResource,
    updateFinalPrice,
    deleteResource,
    updateResourceStatus,
    applyPriceDecay,
    reverifyCondition,
    reuploadResource,
    returnBorrowedResource,
    convertToDonate,
    simulateAging
} = require("../controllers/resourceController");

// Public endpoints
router.get("/", optionalAuth, getResources);
router.get("/verification-challenge", getVerificationChallenge);
router.post("/ai-price-predict", predictAIPrice);
router.get("/user/:userId", getUserResources);
router.get("/:id", optionalAuth, getResourceById);

// Protected mutations
router.post("/", optionalAuth, createResource); // optionalAuth allows legacy/demo fallback or JWT
router.put("/:id", optionalAuth, updateResource);
router.put("/:id/final-price", optionalAuth, updateFinalPrice);
router.put("/:id/status", optionalAuth, updateResourceStatus);
router.delete("/:id", optionalAuth, deleteResource);

// 35-day lifecycle, dynamic depreciation, re-upload & reverification
router.post("/:id/apply-price-decay", optionalAuth, applyPriceDecay);
router.post("/:id/reverify-condition", optionalAuth, reverifyCondition);
router.post("/:id/re-upload", optionalAuth, reuploadResource);
router.post("/:id/return", optionalAuth, returnBorrowedResource);
router.post("/:id/convert-to-donate", optionalAuth, convertToDonate);
router.post("/:id/simulate-aging", simulateAging);

module.exports = router;
