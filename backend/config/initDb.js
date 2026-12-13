const db = require("./db");

const tableQueries = [
    `CREATE TABLE IF NOT EXISTS users (
        user_id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(100) NOT NULL,
        email VARCHAR(150) NOT NULL UNIQUE,
        password VARCHAR(255) DEFAULT NULL,
        college_name VARCHAR(150) DEFAULT NULL,
        role ENUM('student', 'admin') DEFAULT 'student',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS resources (
        resource_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        category ENUM('Books', 'Notes', 'Electronics', 'Lab Equipment', 'Components', 'Other') NOT NULL,
        transaction_type ENUM('Sell', 'Donate', 'Borrow') NOT NULL,
        original_price DECIMAL(10, 2) DEFAULT NULL,
        item_age_months INT DEFAULT NULL,
        working_condition VARCHAR(50) DEFAULT 'Fully Working',
        physical_condition VARCHAR(50) DEFAULT 'Good',
        seller_expected_price DECIMAL(10, 2) DEFAULT NULL,
        ai_recommended_price DECIMAL(10, 2) DEFAULT NULL,
        final_listing_price DECIMAL(10, 2) DEFAULT NULL,
        status ENUM('Available', 'Requested', 'Donated', 'Exchanged', 'Unavailable') DEFAULT 'Available',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS resource_media (
        media_id INT AUTO_INCREMENT PRIMARY KEY,
        resource_id INT NOT NULL,
        media_type ENUM('Photo', 'Video') NOT NULL,
        media_url LONGTEXT NOT NULL,
        storage_public_id VARCHAR(255) DEFAULT NULL,
        verification_status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Verified',
        captured_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS requests (
        request_id INT AUTO_INCREMENT PRIMARY KEY,
        resource_id INT NOT NULL,
        requester_id INT NOT NULL,
        owner_id INT NOT NULL,
        request_message TEXT,
        request_status ENUM('Pending', 'Accepted', 'Rejected', 'Cancelled') DEFAULT 'Pending',
        requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE,
        FOREIGN KEY (requester_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS transactions (
        transaction_id INT AUTO_INCREMENT PRIMARY KEY,
        request_id INT NOT NULL,
        resource_id INT NOT NULL,
        owner_id INT NOT NULL,
        receiver_id INT NOT NULL,
        transaction_type ENUM('Sell', 'Donate', 'Borrow') NOT NULL,
        agreed_price DECIMAL(10, 2) DEFAULT NULL,
        owner_confirmed BOOLEAN DEFAULT FALSE,
        receiver_confirmed BOOLEAN DEFAULT FALSE,
        transaction_status ENUM('Pending', 'Completed', 'Cancelled') DEFAULT 'Pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME DEFAULT NULL,
        FOREIGN KEY (request_id) REFERENCES requests(request_id) ON DELETE CASCADE,
        FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE,
        FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS ratings (
        rating_id INT AUTO_INCREMENT PRIMARY KEY,
        transaction_id INT NOT NULL,
        reviewer_id INT NOT NULL,
        reviewed_user_id INT NOT NULL,
        rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
        feedback TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_transaction_reviewer (transaction_id, reviewer_id),
        FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id) ON DELETE CASCADE,
        FOREIGN KEY (reviewer_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (reviewed_user_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS notifications (
        notification_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        type VARCHAR(50) DEFAULT 'general',
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS wanted_items (
        wanted_id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        category ENUM('Books', 'Notes', 'Electronics', 'Lab Equipment', 'Components', 'Other') NOT NULL,
        status ENUM('Open', 'Fulfilled', 'Cancelled') DEFAULT 'Open',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,

    `CREATE TABLE IF NOT EXISTS reports (
        report_id INT AUTO_INCREMENT PRIMARY KEY,
        reporter_id INT NOT NULL,
        reported_user_id INT DEFAULT NULL,
        resource_id INT DEFAULT NULL,
        reason VARCHAR(255) NOT NULL,
        description TEXT,
        report_status ENUM('Pending', 'Under Review', 'Resolved', 'Rejected') DEFAULT 'Pending',
        admin_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        resolved_at DATETIME DEFAULT NULL,
        FOREIGN KEY (reporter_id) REFERENCES users(user_id) ON DELETE CASCADE,
        FOREIGN KEY (reported_user_id) REFERENCES users(user_id) ON DELETE SET NULL,
        FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`
];

async function initializeDatabase() {
    try {
        console.log("Checking and initializing database tables...");

        for (const query of tableQueries) {
            await db.query(query);
        }

        // Ensure media_url is LONGTEXT so base64 captures and large URLs don't overflow
        try {
            await db.query("ALTER TABLE resource_media MODIFY COLUMN media_url LONGTEXT NOT NULL");
        } catch (alterErr) {
            // Already LONGTEXT or harmless error
        }

        // Ensure safe campus meeting and AI price columns exist
        try {
            await db.query("ALTER TABLE resources ADD COLUMN ai_price_status VARCHAR(50) DEFAULT 'Accepted'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN pickup_location VARCHAR(255) DEFAULT 'Near Central Library (Main Entrance)'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN meeting_time_window VARCHAR(100) DEFAULT '10:00 AM - 12:00 PM (College Timings)'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN borrow_duration VARCHAR(100) DEFAULT '14 Days (2 Weeks)'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN borrow_days INT DEFAULT 14");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN borrow_deposit DECIMAL(10, 2) DEFAULT 0.00");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE requests ADD COLUMN requested_days INT DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE requests ADD COLUMN proposed_price DECIMAL(10, 2) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources MODIFY COLUMN status ENUM('Available', 'Requested', 'Donated', 'Exchanged', 'Borrowed', 'Unavailable') DEFAULT 'Available'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE transactions MODIFY COLUMN transaction_status ENUM('Pending', 'Completed', 'Returned', 'Cancelled') DEFAULT 'Pending'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE requests ADD COLUMN meeting_location VARCHAR(255) DEFAULT 'Near Central Library (Main Entrance)'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE requests ADD COLUMN meeting_time VARCHAR(100) DEFAULT '11:00 AM (College Timings: 9 AM - 5 PM)'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE transactions ADD COLUMN meeting_location VARCHAR(255) DEFAULT 'Near Central Library (Main Entrance)'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE transactions ADD COLUMN meeting_time VARCHAR(100) DEFAULT '11:00 AM (College Timings: 9 AM - 5 PM)'");
        } catch (e) {}

        // Ensure geotag columns exist in resources table
        try {
            await db.query("ALTER TABLE resources ADD COLUMN geotag_latitude DECIMAL(10, 8) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN geotag_longitude DECIMAL(11, 8) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN geotag_location VARCHAR(255) DEFAULT 'Campus Verified GPS Handover Spot'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN is_geotagged BOOLEAN DEFAULT TRUE");
        } catch (e) {}

        // Ensure bargain discount and phone number columns exist
        try {
            await db.query("ALTER TABLE resources ADD COLUMN bargain_discount INT DEFAULT 0");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE wanted_items ADD COLUMN budget DECIMAL(10, 2) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE users ADD COLUMN phone_number VARCHAR(20) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE users ADD COLUMN password VARCHAR(255) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE requests ADD COLUMN seller_phone VARCHAR(20) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE transactions ADD COLUMN seller_phone VARCHAR(20) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE transactions ADD COLUMN bargain_discount DECIMAL(5, 2) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE notifications ADD COLUMN type VARCHAR(50) DEFAULT 'general'");
        } catch (e) {}

        // Ensure 30-day stale item depreciation & quality reverification columns exist
        try {
            await db.query("ALTER TABLE resources ADD COLUMN original_listing_price DECIMAL(10, 2) DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN price_decay_applied BOOLEAN DEFAULT FALSE");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN decay_discount_pct INT DEFAULT 0");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN last_reverified_at DATETIME DEFAULT CURRENT_TIMESTAMP");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN reverification_status VARCHAR(50) DEFAULT 'Fresh'");
        } catch (e) {}

        // Privacy-preserving verification & 30-day/35-day automated lifecycle columns
        try {
            await db.query("ALTER TABLE resources ADD COLUMN verification_status VARCHAR(50) DEFAULT 'Verification Pending'");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN last_verified_at DATETIME DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN verification_expires_at DATETIME DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN placed_date DATE DEFAULT NULL");
        } catch (e) {}
        try {
            await db.query("UPDATE resources SET placed_date = DATE(created_at) WHERE placed_date IS NULL");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN reverification_notified_day25 BOOLEAN DEFAULT FALSE");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN reverification_notified_day28 BOOLEAN DEFAULT FALSE");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN is_paused BOOLEAN DEFAULT FALSE");
        } catch (e) {}
        try {
            await db.query("ALTER TABLE resources ADD COLUMN pause_reason VARCHAR(100) DEFAULT NULL");
        } catch (e) {}

        // Create Private Location Records Table (GPS coordinates kept strictly private, never exposed in public feeds)
        try {
            await db.query(`
                CREATE TABLE IF NOT EXISTS private_location_records (
                    record_id INT AUTO_INCREMENT PRIMARY KEY,
                    resource_id INT NOT NULL,
                    user_id INT NOT NULL,
                    latitude DECIMAL(10, 8) NOT NULL,
                    longitude DECIMAL(11, 8) NOT NULL,
                    accuracy_meters DECIMAL(8, 2) DEFAULT NULL,
                    device_timestamp DATETIME DEFAULT NULL,
                    server_timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
                    ip_address VARCHAR(45) DEFAULT NULL,
                    spoofing_flags VARCHAR(255) DEFAULT NULL,
                    FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);
        } catch (e) {}

        // Create Verification History Table (Records every 30-day verification & renewal milestone)
        try {
            await db.query(`
                CREATE TABLE IF NOT EXISTS verification_history (
                    history_id INT AUTO_INCREMENT PRIMARY KEY,
                    resource_id INT NOT NULL,
                    user_id INT NOT NULL,
                    verification_status VARCHAR(50) NOT NULL,
                    verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    expires_at DATETIME NOT NULL,
                    challenge_code VARCHAR(50) DEFAULT NULL,
                    verification_notes TEXT DEFAULT NULL,
                    FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);
        } catch (e) {}

        // Create Audit Logs Table for Security, Moderation & Traceability
        try {
            await db.query(`
                CREATE TABLE IF NOT EXISTS audit_logs (
                    log_id INT AUTO_INCREMENT PRIMARY KEY,
                    user_id INT DEFAULT NULL,
                    action VARCHAR(100) NOT NULL,
                    target_type VARCHAR(50) NOT NULL,
                    target_id INT DEFAULT NULL,
                    details JSON DEFAULT NULL,
                    ip_address VARCHAR(45) DEFAULT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);
        } catch (e) {}

        // Safe backward-compatible initialization of existing listings without expiry
        try {
            await db.query(`
                UPDATE resources SET
                    verification_status = CASE
                        WHEN is_geotagged = 1 OR geotag_latitude IS NOT NULL THEN 'Campus Verified'
                        ELSE 'Verification Pending'
                    END,
                    last_verified_at = COALESCE(last_verified_at, created_at, NOW()),
                    verification_expires_at = COALESCE(verification_expires_at, DATE_ADD(COALESCE(created_at, NOW()), INTERVAL 35 DAY))
                WHERE verification_expires_at IS NULL;
            `);
        } catch (e) {}
        try {
            await db.query("SET GLOBAL sort_buffer_size = 4194304");
        } catch (e) {}
        try {
            await db.query("SET SESSION sort_buffer_size = 4194304");
        } catch (e) {}

        // Ensure standard campus students exist so foreign key checks always succeed
        try {
            await db.query(`
                INSERT IGNORE INTO users (user_id, full_name, email, college_name, role) VALUES
                (1, 'Test Student', 'teststudent@example.com', 'The National Institute of Engineering', 'student'),
                (2, 'Priya Patel', 'priya.patel@campus.edu', 'Electronics & Communication', 'student'),
                (3, 'Arun Kumar', 'arun.kumar@campus.edu', 'Mechanical Engineering', 'student'),
                (4, 'Sneha Reddy', 'sneha.reddy@campus.edu', 'Civil Engineering', 'student');
            `);
        } catch (seedUserErr) {
            console.warn("User upsert notice:", seedUserErr.message);
        }

        // Seed resources if empty
        const [resources] = await db.query("SELECT COUNT(*) AS count FROM resources");
        if (resources[0].count === 0) {
            console.log("Seeding initial resources...");
            await db.query(`
                INSERT INTO resources (resource_id, user_id, title, description, category, transaction_type, original_price, item_age_months, working_condition, physical_condition, seller_expected_price, ai_recommended_price, final_listing_price, status) VALUES
                (1, 1, 'Data Structures & Algorithms in C++ (4th Edition)', 'Well-preserved textbook with highlighted notes, perfect for 2nd and 3rd year CS students.', 'Books', 'Sell', 850.00, 10, 'Fully Working', 'Good', 400.00, 420.00, 400.00, 'Available'),
                (2, 1, 'Arduino Uno R3 Starter Kit with Sensors', 'Complete Arduino starter kit with breadboard, LEDs, ultrasonic sensor, and jumper wires. Used for one semester.', 'Electronics', 'Sell', 1600.00, 8, 'Fully Working', 'Excellent', 900.00, 950.00, 900.00, 'Available'),
                (3, 2, 'Engineering Graphics Mini Drafter & Sheet Holder', 'Accurate drafter in pristine condition. Donating to any 1st-year engineering student in need.', 'Lab Equipment', 'Donate', 650.00, 12, 'Fully Working', 'Good', 0.00, NULL, 0.00, 'Available'),
                (4, 3, 'Digital Multimeter DT-830D', 'Handheld multimeter for electrical & electronics lab practicals. Available to borrow for project weeks.', 'Components', 'Borrow', 450.00, 6, 'Fully Working', 'Good', 100.00, NULL, 0.00, 'Available');
            `);
        }

        // Seed wanted items if empty — only after verifying user_id 2 and 4 exist
        const [wanted] = await db.query("SELECT COUNT(*) AS count FROM wanted_items");
        if (wanted[0].count === 0) {
            console.log("Seeding initial wanted items...");
            // Look up actual user IDs to avoid FK constraint failures
            const [userRows] = await db.query(
                "SELECT user_id FROM users ORDER BY user_id ASC LIMIT 4"
            );
            if (userRows.length >= 2) {
                const uid1 = userRows[1] ? userRows[1].user_id : userRows[0].user_id;
                const uid2 = userRows[3] ? userRows[3].user_id : userRows[userRows.length - 1].user_id;
                try {
                    await db.query(`
                        INSERT INTO wanted_items (user_id, title, description, category, status) VALUES
                        (?, 'Casio FX-991EX Scientific Calculator', 'Looking for a scientific calculator for semester end exams. Willing to buy or borrow for a week.', 'Electronics', 'Open'),
                        (?, 'Signals and Systems by Oppenheim', 'Need 2nd edition textbook for ECE 4th semester.', 'Books', 'Open');
                    `, [uid1, uid2]);
                    console.log("Wanted items seeded successfully.");
                } catch (wErr) {
                    console.warn("Skipping wanted items seed (FK check):", wErr.message);
                }
            } else {
                console.warn("Not enough users to seed wanted items — skipping.");
            }
        }

        console.log("Database tables verified and ready.");
    } catch (error) {
        console.error("Database initialization warning:", error.message);
    }
}

module.exports = initializeDatabase;
