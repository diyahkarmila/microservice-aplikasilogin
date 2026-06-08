-- ─────────────────────────────────────────────────────────
-- Init script untuk database logindb
-- Dijalankan otomatis saat container MySQL pertama kali dibuat
-- ─────────────────────────────────────────────────────────

-- Buat database (sudah dibuat via env MYSQL_DATABASE, ini untuk konfirmasi)
CREATE DATABASE IF NOT EXISTS logindb CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE logindb;

-- Buat tabel users
CREATE TABLE IF NOT EXISTS users (
    id           INT          AUTO_INCREMENT PRIMARY KEY,
    username     VARCHAR(50)  UNIQUE NOT NULL,
    password     VARCHAR(255) NOT NULL,
    created_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contoh data dummy (opsional, password = "admin123")
-- Hash bcrypt untuk password "admin123"
INSERT IGNORE INTO users (username, password) VALUES
  ('admin', '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj2NkJ3K5YeS');

SELECT 'Database initialized successfully!' AS status;
