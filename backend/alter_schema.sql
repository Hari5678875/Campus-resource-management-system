-- Add phone_number, password and password_hash to users
ALTER TABLE users
  ADD COLUMN phone_number VARCHAR(20) NULL AFTER email,
  ADD COLUMN password VARCHAR(255) NULL AFTER phone_number,
  ADD COLUMN password_hash VARCHAR(255) NULL AFTER password;

-- Add bargain fields to transactions
ALTER TABLE transactions
  ADD COLUMN bargain_discount DECIMAL(5,2) NULL AFTER agreed_price,
  ADD COLUMN seller_confirmed BOOLEAN DEFAULT FALSE AFTER receiver_confirmed,
  ADD COLUMN buyer_confirmed  BOOLEAN DEFAULT FALSE AFTER seller_confirmed;

-- Add 30-day stale item quality reverification & price decay fields to resources
ALTER TABLE resources
  ADD COLUMN original_listing_price DECIMAL(10, 2) DEFAULT NULL,
  ADD COLUMN price_decay_applied BOOLEAN DEFAULT FALSE,
  ADD COLUMN decay_discount_pct INT DEFAULT 0,
  ADD COLUMN last_reverified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN reverification_status VARCHAR(50) DEFAULT 'Fresh';


-- Add privacy-preserving verification and 35-day automated lifecycle columns
ALTER TABLE resources
  ADD COLUMN placed_date DATE DEFAULT NULL,
  ADD COLUMN borrow_duration VARCHAR(100) DEFAULT '14 Days (2 Weeks)',
  ADD COLUMN borrow_deposit DECIMAL(10, 2) DEFAULT 0.00,
  MODIFY COLUMN status ENUM('Available', 'Requested', 'Donated', 'Exchanged', 'Borrowed', 'Unavailable') DEFAULT 'Available',
  ADD COLUMN verification_status VARCHAR(50) DEFAULT 'Verification Pending',
  ADD COLUMN last_verified_at DATETIME DEFAULT NULL,
  ADD COLUMN verification_expires_at DATETIME DEFAULT NULL,
  ADD COLUMN reverification_notified_day25 BOOLEAN DEFAULT FALSE,
  ADD COLUMN reverification_notified_day28 BOOLEAN DEFAULT FALSE,
  ADD COLUMN is_paused BOOLEAN DEFAULT FALSE,
  ADD COLUMN pause_reason VARCHAR(100) DEFAULT NULL;

-- Private Location Records Table (GPS coordinates stored securely and never exposed in public marketplace APIs)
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

-- Verification History Table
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

-- Audit Logs Table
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

/*
ROLLBACK INSTRUCTIONS (Execute only if rolling back this migration):
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS verification_history;
DROP TABLE IF EXISTS private_location_records;
ALTER TABLE resources
  DROP COLUMN IF EXISTS verification_status,
  DROP COLUMN IF EXISTS last_verified_at,
  DROP COLUMN IF EXISTS verification_expires_at,
  DROP COLUMN IF EXISTS reverification_notified_day25,
  DROP COLUMN IF EXISTS reverification_notified_day28,
  DROP COLUMN IF EXISTS is_paused,
  DROP COLUMN IF EXISTS pause_reason;
*/
