-- cloudops_db schema for Phase 2 (MySQL 8.4)
-- Synchronized with migrations 001_initial.sql and 002_security_and_seed.sql

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Authentication & RBAC domain
CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(32) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS permissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  key_name VARCHAR(64) NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INT NOT NULL,
  permission_id INT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admin_users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(100) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role_id INT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  last_login_ip VARCHAR(45) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id),
  INDEX idx_admin_users_locked_until (locked_until)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  session_family_id CHAR(36) NULL,
  refresh_token_hash CHAR(64) NOT NULL,
  user_agent VARCHAR(255),
  ip_address VARCHAR(45),
  expires_at DATETIME NOT NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_reason VARCHAR(64) NULL,
  revoked_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE,
  INDEX (refresh_token_hash),
  INDEX idx_user_sessions_family (session_family_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  email VARCHAR(255),
  ip_address VARCHAR(45),
  attempted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  success BOOLEAN,
  INDEX (email, ip_address)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE,
  UNIQUE (token_hash)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE CASCADE,
  UNIQUE (token_hash)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  action VARCHAR(64) NOT NULL,
  details TEXT,
  ip_address VARCHAR(45),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES admin_users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Infrastructure monitoring domain
CREATE TABLE IF NOT EXISTS servers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  hostname VARCHAR(64) NOT NULL UNIQUE,
  role VARCHAR(32) NOT NULL,
  host_state ENUM('UP','DOWN','UNREACHABLE','UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
  private_ip VARCHAR(45) NOT NULL,
  public_ip VARCHAR(45),
  os VARCHAR(64),
  cpu VARCHAR(32),
  ram VARCHAR(32),
  puppet_managed BOOLEAN NOT NULL DEFAULT FALSE,
  monitoring_source VARCHAR(32) NOT NULL DEFAULT 'mock',
  puppet_last_run_at DATETIME NULL,
  puppet_run_status VARCHAR(32) NULL,
  puppet_changed_resources INT NOT NULL DEFAULT 0,
  puppet_failed_resources INT NOT NULL DEFAULT 0,
  puppet_drift_detected BOOLEAN NOT NULL DEFAULT FALSE,
  puppet_report_summary TEXT NULL,
  telemetry_updated_at DATETIME NULL,
  last_seen TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_servers_monitoring_source (monitoring_source)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS monitored_services (
  id INT AUTO_INCREMENT PRIMARY KEY,
  server_id INT NOT NULL,
  name VARCHAR(64) NOT NULL,
  check_command VARCHAR(128),
  state ENUM('OK','WARNING','CRITICAL','UNKNOWN') DEFAULT 'UNKNOWN',
  last_check TIMESTAMP NULL,
  last_state_change TIMESTAMP NULL,
  response_time_ms INT,
  output TEXT,
  perfdata TEXT NULL,
  check_attempt INT NOT NULL DEFAULT 1,
  monitoring_source VARCHAR(32) NOT NULL DEFAULT 'mock',
  FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
  UNIQUE (server_id, name),
  INDEX idx_services_state (state)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS incidents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  service_id INT NOT NULL,
  severity ENUM('LOW','MEDIUM','HIGH','CRITICAL') NOT NULL,
  status ENUM('OPEN','ACKNOWLEDGED','RESOLVED','CLOSED') DEFAULT 'OPEN',
  detection_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  acknowledgment_time TIMESTAMP NULL,
  resolution_time TIMESTAMP NULL,
  notes TEXT,
  FOREIGN KEY (service_id) REFERENCES monitored_services(id) ON DELETE CASCADE,
  INDEX idx_incidents_service_status (service_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS monitoring_snapshots (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  server_id INT NOT NULL,
  service_id INT NOT NULL,
  captured_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  state ENUM('OK','WARNING','CRITICAL','UNKNOWN') NOT NULL,
  response_time_ms INT,
  FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES monitored_services(id) ON DELETE CASCADE,
  INDEX (captured_at)
) ENGINE=InnoDB;
