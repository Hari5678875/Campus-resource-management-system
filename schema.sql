-- Campus Resource Sharing and Reuse Platform
-- Complete Database Schema and Initial Seed Data

CREATE DATABASE IF NOT EXISTS campus_resource_sharing;
USE campus_resource_sharing;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password VARCHAR(255) DEFAULT NULL,
    college_name VARCHAR(150) DEFAULT NULL,
    role ENUM('student', 'admin') DEFAULT 'student',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Resources Table
CREATE TABLE IF NOT EXISTS resources (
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
    ai_price_status ENUM('Pending', 'Accepted', 'Rejected') DEFAULT 'Accepted',
    pickup_location VARCHAR(255) DEFAULT 'Near Central Library (Main Entrance)',
    meeting_time_window VARCHAR(100) DEFAULT '10:00 AM - 12:00 PM (College Timings)',
    status ENUM('Available', 'Requested', 'Donated', 'Exchanged', 'Unavailable') DEFAULT 'Available',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Resource Media Table (Live Capture & Upload Verification)
CREATE TABLE IF NOT EXISTS resource_media (
    media_id INT AUTO_INCREMENT PRIMARY KEY,
    resource_id INT NOT NULL,
    media_type ENUM('Photo', 'Video') NOT NULL,
    media_url LONGTEXT NOT NULL,
    storage_public_id VARCHAR(255) DEFAULT NULL,
    verification_status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Verified',
    captured_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Requests Table (Resource Requests between students)
CREATE TABLE IF NOT EXISTS requests (
    request_id INT AUTO_INCREMENT PRIMARY KEY,
    resource_id INT NOT NULL,
    requester_id INT NOT NULL,
    owner_id INT NOT NULL,
    request_message TEXT,
    meeting_location VARCHAR(255) DEFAULT 'Near Central Library (Main Entrance)',
    meeting_time VARCHAR(100) DEFAULT '11:00 AM (College Timings: 9 AM - 5 PM)',
    request_status ENUM('Pending', 'Accepted', 'Rejected', 'Cancelled') DEFAULT 'Pending',
    requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE,
    FOREIGN KEY (requester_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Transactions Table (Physical Handover and Dual Confirmations)
CREATE TABLE IF NOT EXISTS transactions (
    transaction_id INT AUTO_INCREMENT PRIMARY KEY,
    request_id INT NOT NULL,
    resource_id INT NOT NULL,
    owner_id INT NOT NULL,
    receiver_id INT NOT NULL,
    transaction_type ENUM('Sell', 'Donate', 'Borrow') NOT NULL,
    agreed_price DECIMAL(10, 2) DEFAULT NULL,
    meeting_location VARCHAR(255) DEFAULT 'Near Central Library (Main Entrance)',
    meeting_time VARCHAR(100) DEFAULT '11:00 AM (College Timings: 9 AM - 5 PM)',
    owner_confirmed BOOLEAN DEFAULT FALSE,
    receiver_confirmed BOOLEAN DEFAULT FALSE,
    transaction_status ENUM('Pending', 'Completed', 'Cancelled') DEFAULT 'Pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME DEFAULT NULL,
    FOREIGN KEY (request_id) REFERENCES requests(request_id) ON DELETE CASCADE,
    FOREIGN KEY (resource_id) REFERENCES resources(resource_id) ON DELETE CASCADE,
    FOREIGN KEY (owner_id) REFERENCES users(user_id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Ratings Table (Peer Trust & Reputation)
CREATE TABLE IF NOT EXISTS ratings (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Notifications Table
CREATE TABLE IF NOT EXISTS notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(50) DEFAULT 'general',
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Wanted Items Table (Campus Wishlist)
CREATE TABLE IF NOT EXISTS wanted_items (
    wanted_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    category ENUM('Books', 'Notes', 'Electronics', 'Lab Equipment', 'Components', 'Other') NOT NULL,
    status ENUM('Open', 'Fulfilled', 'Cancelled') DEFAULT 'Open',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Reports Table (Content Moderation)
CREATE TABLE IF NOT EXISTS reports (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sample Seed Data
INSERT IGNORE INTO users (user_id, full_name, email, college_name, role) VALUES
(1, 'Rahul Sharma', 'rahul.sharma@campus.edu', 'Engineering Institute', 'student'),
(2, 'Priya Patel', 'priya.patel@campus.edu', 'Engineering Institute', 'student'),
(3, 'Arun Kumar', 'arun.kumar@campus.edu', 'Engineering Institute', 'student'),
(4, 'Sneha Reddy', 'sneha.reddy@campus.edu', 'Engineering Institute', 'student');

INSERT IGNORE INTO resources (resource_id, user_id, title, description, category, transaction_type, original_price, item_age_months, working_condition, physical_condition, seller_expected_price, ai_recommended_price, final_listing_price, status) VALUES
(1, 1, 'Data Structures & Algorithms in C++ (4th Edition)', 'Well-preserved textbook with highlighted notes, perfect for 2nd and 3rd year CS students.', 'Books', 'Sell', 850.00, 10, 'Fully Working', 'Good', 400.00, 420.00, 400.00, 'Available'),
(2, 1, 'Arduino Uno R3 Starter Kit with Sensors', 'Complete Arduino starter kit with breadboard, LEDs, ultrasonic sensor, and jumper wires. Used for one semester.', 'Electronics', 'Sell', 1600.00, 8, 'Fully Working', 'Excellent', 900.00, 950.00, 900.00, 'Available'),
(3, 2, 'Engineering Graphics Mini Drafter & Sheet Holder', 'Accurate drafter in pristine condition. Donating to any 1st-year engineering student in need.', 'Lab Equipment', 'Donate', 650.00, 12, 'Fully Working', 'Good', 0.00, NULL, 0.00, 'Available'),
(4, 3, 'Digital Multimeter DT-830D', 'Handheld multimeter for electrical & electronics lab practicals. Available to borrow for project weeks.', 'Components', 'Borrow', 450.00, 6, 'Fully Working', 'Good', 100.00, NULL, 0.00, 'Available');

INSERT IGNORE INTO wanted_items (wanted_id, user_id, title, description, category, status) VALUES
(1, 2, 'Casio FX-991EX Scientific Calculator', 'Looking for a scientific calculator for semester end exams. Willing to buy or borrow for a week.', 'Electronics', 'Open'),
(2, 4, 'Signals and Systems by Oppenheim', 'Need 2nd edition textbook for ECE 4th semester.', 'Books', 'Open');
