const express = require("express");
const router = express.Router();

const upload = require("../middleware/uploadMiddleware");
const { uploadMedia } = require("../controllers/mediaController");

router.post(
    "/:resourceId",
    (req, res, next) => {
        console.log("MEDIA UPLOAD REQUEST RECEIVED");
        next();
    },
    upload.single("media"),
    (req, res, next) => {
        console.log("MULTER BODY:", req.body);
        console.log("MULTER FILE:", req.file?.originalname);
        next();
    },
    uploadMedia
);

module.exports = router;