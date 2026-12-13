const express = require("express");
const router = express.Router();

const {
    getRequests,
    getUserRequests,
    createRequest,
    updateRequestStatus
} = require("../controllers/requestController");

router.get("/", getRequests);
router.get("/user/:userId", getUserRequests);
router.post("/", createRequest);
router.put("/:id/status", updateRequestStatus);

module.exports = router;
