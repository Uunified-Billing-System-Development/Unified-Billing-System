-- Shared UBS schema. app.py initializes this local database on first run.
-- Safe to rerun: existing rows are not dropped.
CREATE DATABASE IF NOT EXISTS ubs_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ubs_dev;
CREATE TABLE IF NOT EXISTS users (
  user_id VARCHAR(40) PRIMARY KEY, username VARCHAR(80) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL, email VARCHAR(254) NOT NULL UNIQUE,
  phone VARCHAR(10), gender VARCHAR(12), dob DATE, department VARCHAR(50),
  password_hash VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'employee',
  permissions JSON NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
  photo MEDIUMBLOB, photo_mime VARCHAR(40)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS customers (
  customer_id VARCHAR(20) PRIMARY KEY, customer_name VARCHAR(120) NOT NULL,
  dob DATE, gender VARCHAR(20), customer_type VARCHAR(30) NOT NULL,
  email VARCHAR(254) NOT NULL, phone VARCHAR(10) NOT NULL, alternate VARCHAR(10),
  address VARCHAR(500) NOT NULL, city VARCHAR(120) NOT NULL, state VARCHAR(120) NOT NULL,
  pin CHAR(6) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS subscription_plans (
  name VARCHAR(100) PRIMARY KEY, price DECIMAL(12,2) NOT NULL,
  frequency VARCHAR(20) NOT NULL, status ENUM('Active','Inactive') NOT NULL DEFAULT 'Active',
  CHECK(price > 0)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS pricing_rules (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL,
  old_price DECIMAL(12,2) NOT NULL, new_price DECIMAL(12,2) NOT NULL,
  effective_date DATE NOT NULL, status ENUM('Pending','Approved') NOT NULL,
  UNIQUE KEY unique_version (name,effective_date), CHECK(old_price >= 0 AND new_price > 0)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS pricing_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, message VARCHAR(500) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS usage_records (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, customer_id VARCHAR(20) NOT NULL,
  product VARCHAR(150) NOT NULL, quantity INT NOT NULL,
  from_date DATE NOT NULL, to_date DATE NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY(customer_id) REFERENCES customers(customer_id), CHECK(quantity > 0),
  CHECK(from_date <= to_date)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS invoices (
  invoice_id BIGINT AUTO_INCREMENT PRIMARY KEY, invoice_number VARCHAR(30) UNIQUE,
  customer_id VARCHAR(20) NOT NULL, customer_name VARCHAR(120) NOT NULL,
  invoice_date DATE NOT NULL, start_date DATE NOT NULL, end_date DATE NOT NULL,
  total_amount DECIMAL(14,2) NOT NULL,
  FOREIGN KEY(customer_id) REFERENCES customers(customer_id), CHECK(total_amount > 0),
  CHECK(start_date <= end_date)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS invoice_items (
  item_id BIGINT AUTO_INCREMENT PRIMARY KEY, invoice_id BIGINT NOT NULL,
  item_name VARCHAR(150) NOT NULL, quantity INT NOT NULL, price DECIMAL(12,2) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  FOREIGN KEY(invoice_id) REFERENCES invoices(invoice_id) ON DELETE CASCADE,
  CHECK(quantity > 0 AND price > 0 AND amount > 0)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS payments (
  payment_id BIGINT AUTO_INCREMENT PRIMARY KEY, invoice_id BIGINT NOT NULL,
  amount DECIMAL(14,2) NOT NULL, payment_date DATE NOT NULL,
  payment_mode VARCHAR(30) NOT NULL, transaction_ref VARCHAR(100), notes VARCHAR(300),
  status VARCHAR(20) NOT NULL DEFAULT 'Successful',
  FOREIGN KEY(invoice_id) REFERENCES invoices(invoice_id) ON DELETE RESTRICT,
  CHECK(amount > 0)
) ENGINE=InnoDB;
-- Infrastructure only, not new student use cases: revocable sessions and
-- shared login throttling. No sample customer, billing or password data.
CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id VARCHAR(40) NOT NULL,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX session_expiry(expires_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS login_attempts (
  rate_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  window_id BIGINT NOT NULL,
  attempts INT UNSIGNED NOT NULL,
  PRIMARY KEY(rate_key,window_id),
  INDEX throttle_expiry(window_id)
) ENGINE=InnoDB;
