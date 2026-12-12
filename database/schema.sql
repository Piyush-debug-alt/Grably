CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(60) NOT NULL,
  role ENUM('donor','receiver','ngo','organiser','admin') NOT NULL,
  donor_kind ENUM('household','restaurant') DEFAULT NULL,
  ngo_type ENUM('food_relief','animal_shelter') DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS revoked_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  expires_at TIMESTAMP NOT NULL,
  INDEX (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS demo_fixture_users (
  user_id INT UNSIGNED PRIMARY KEY,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS profiles (
  user_id INT UNSIGNED PRIMARY KEY,
  organisation VARCHAR(100) NOT NULL DEFAULT '',
  bio VARCHAR(350) NOT NULL DEFAULT '',
  area VARCHAR(100) NOT NULL DEFAULT '',
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS saved_listings (
  user_id INT UNSIGNED NOT NULL,
  listing_id CHAR(24) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, listing_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  message VARCHAR(250) NOT NULL,
  link VARCHAR(100) NOT NULL,
  read_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX (user_id, id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS listing_reports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  listing_id CHAR(24) NOT NULL,
  reason VARCHAR(40) NOT NULL,
  notes VARCHAR(350) NOT NULL DEFAULT '',
  status ENUM('open','dismissed','removed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, listing_id),
  INDEX (status, id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS listing_locks (
  listing_id CHAR(24) PRIMARY KEY
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  listing_id CHAR(24) NOT NULL,
  owner_id INT UNSIGNED NOT NULL,
  receiver_id INT UNSIGNED NOT NULL,
  listing_name VARCHAR(100) NOT NULL,
  terms_hash CHAR(64) DEFAULT NULL,
  status ENUM('pending','approved','rejected','collected','expired','cancelled') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (listing_id, receiver_id),
  INDEX (owner_id, created_at),
  INDEX (receiver_id, created_at),
  FOREIGN KEY (owner_id) REFERENCES users(id),
  FOREIGN KEY (receiver_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL UNIQUE,
  listing_id CHAR(24) NOT NULL UNIQUE,
  quantity DECIMAL(10,2) NOT NULL,
  unit VARCHAR(16) NOT NULL,
  price DECIMAL(10,2) DEFAULT NULL,
  listing_type ENUM('donation','sale') DEFAULT NULL,
  audience ENUM('people','animal_shelters') DEFAULT NULL,
  demo BOOLEAN DEFAULT NULL,
  needs_sync BOOLEAN NOT NULL DEFAULT TRUE,
  status ENUM('approved','collected','expired','cancelled') NOT NULL DEFAULT 'approved',
  approved_at TIMESTAMP NULL DEFAULT NULL,
  collected_at TIMESTAMP NULL,
  INDEX (status),
  INDEX orders_needing_sync (needs_sync, id),
  FOREIGN KEY (request_id) REFERENCES requests(id)
) ENGINE=InnoDB;
