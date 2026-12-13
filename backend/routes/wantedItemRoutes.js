
const express = require("express");
const router = express.Router();

const {
    getWantedItems,
    createWantedItem,
    updateWantedItemStatus,
    deleteWantedItem
} = require("../controllers/wantedItemController");

router.get("/", getWantedItems);
router.post("/", createWantedItem);
router.put("/:id/status", updateWantedItemStatus);
router.delete("/:id", deleteWantedItem);

module.exports = router;
