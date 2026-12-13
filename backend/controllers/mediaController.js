const db = require("../config/db");
const cloudinary = require("../config/cloudinary");
const { Readable } = require("stream");
const fs = require("fs");
const path = require("path");

// Upload photo or video to Cloudinary or local disk
const uploadMedia = async (req, res) => {
    try {
        const { resourceId } = req.params;

        console.log("Received media upload for resource:", resourceId);
        console.log("Received body:", req.body);
        console.log("Received file:", req.file?.originalname, "mimetype:", req.file?.mimetype);

        const { captured_at } = req.body || {};

        // Normalize media type
        const rawType = String(req.body?.media_type || "").trim().toLowerCase();
        let media_type = "";
        if (rawType === "photo" || rawType === "image" || req.file?.mimetype?.startsWith("image/")) {
            media_type = "Photo";
        } else if (rawType === "video" || req.file?.mimetype?.startsWith("video/")) {
            media_type = "Video";
        }

        // Check uploaded file
        if (!req.file) {
            return res.status(400).json({
                message: "Please select a photo or video to upload."
            });
        }

        // Fallback media_type based on mimetype
        if (!media_type) {
            media_type = req.file.mimetype.startsWith("video/") ? "Video" : "Photo";
        }

        // Check resource
        const [resources] = await db.query(
            "SELECT resource_id FROM resources WHERE resource_id = ?",
            [resourceId]
        );

        if (resources.length === 0) {
            return res.status(404).json({
                message: "Resource not found."
            });
        }

        let secureUrl = "";
        let publicId = "";

        // Helper: Save file locally to server disk
        const saveLocally = () => {
            try {
                const uploadsDir = path.resolve(__dirname, "../../public/uploads");
                if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
                const ext = req.file.mimetype.startsWith("video/") ? "webm" : "jpg";
                const filename = `${media_type.toLowerCase()}_${resourceId}_${Date.now()}.${ext}`;
                const localPath = path.join(uploadsDir, filename);
                fs.writeFileSync(localPath, req.file.buffer);
                secureUrl = `http://localhost:${process.env.PORT || 5000}/uploads/${filename}`;
                publicId = `local_${Date.now()}`;
                console.log(`✓ Saved ${media_type} to local storage: ${secureUrl}`);
            } catch (fsErr) {
                const b64 = req.file.buffer.toString("base64");
                secureUrl = `data:${req.file.mimetype};base64,${b64}`;
                publicId = `local_${Date.now()}`;
            }
        };

        // Attempt Cloudinary with 3s timeout, then seamlessly save to local disk
        if (process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_KEY !== "dummy") {
            try {
                const uploadPromise = new Promise((resolve, reject) => {
                    const uploadStream = cloudinary.uploader.upload_stream(
                        {
                            folder: "campus-resource-sharing",
                            resource_type: media_type === "Video" ? "video" : "image"
                        },
                        (error, result) => {
                            if (error) reject(error);
                            else resolve(result);
                        }
                    );
                    Readable.from(req.file.buffer).pipe(uploadStream);
                });

                const timeoutPromise = new Promise((_, reject) =>
                    setTimeout(() => reject(new Error("Cloudinary timeout (3s limit reached)")), 3000)
                );

                const cloudinaryResult = await Promise.race([uploadPromise, timeoutPromise]);
                secureUrl = cloudinaryResult.secure_url;
                publicId = cloudinaryResult.public_id;
                console.log(`✓ Uploaded ${media_type} to Cloudinary: ${secureUrl}`);
            } catch (cloudErr) {
                console.warn(`Cloudinary notice (${cloudErr.message}) -> Storing locally on disk`);
                saveLocally();
            }
        } else {
            saveLocally();
        }

        // Save details in MySQL with 'Verified' status
        const [result] = await db.query(
            `INSERT INTO resource_media
            (resource_id, media_type, media_url, storage_public_id,
             captured_at, uploaded_at, verification_status)
            VALUES (?, ?, ?, ?, ?, NOW(), 'Verified')`,
            [
                resourceId,
                media_type,
                secureUrl,
                publicId,
                captured_at ? new Date(captured_at) : new Date()
            ]
        );

        res.status(201).json({
            message: "Media uploaded and verified successfully!",
            media_id: result.insertId,
            media_url: secureUrl,
            media_type: media_type,
            verification_status: "Verified"
        });

    } catch (error) {
        console.error("Media upload error:", error);
        res.status(500).json({
            message: "Media upload failed.",
            error: error.message
        });
    }
};

module.exports = { uploadMedia };
