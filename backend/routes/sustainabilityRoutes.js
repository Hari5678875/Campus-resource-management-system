const express = require("express");
const router = express.Router();
const { getSustainabilityStats } = require("../controllers/sustainabilityController");

router.get("/stats", getSustainabilityStats);

module.exports = router;
