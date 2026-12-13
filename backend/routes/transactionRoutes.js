const express = require("express");
const router = express.Router();

const {
    getTransactions,
    getTransactionById,
    createTransaction,
    confirmTransaction,
    getTransactionHistory,
    setBargain,
    acceptBargain,
    getContact
} = require("../controllers/transactionController");

router.get("/", getTransactions);
router.get("/:id", getTransactionById);
router.post("/", createTransaction);
router.put("/:id/confirm", confirmTransaction);
router.get("/user/:userId", getTransactionHistory);
router.post('/:id/bargain', setBargain);
router.post('/:id/accept', acceptBargain);
router.get('/:id/contact', getContact);

module.exports = router;
