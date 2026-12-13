const multer = require("multer");

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
    console.log("File name:", file.originalname);
    console.log("MIME type:", file.mimetype);

    const isImage = file.mimetype.startsWith("image/");
    const isVideo =
        file.mimetype.startsWith("video/") ||
        file.mimetype === "text/plain" ||
        file.mimetype === "application/octet-stream";

    if (isImage || isVideo) {
        cb(null, true);
    } else {
        cb(new Error("Unsupported file type: " + file.mimetype));
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 50 * 1024 * 1024
    }
});

module.exports = upload;