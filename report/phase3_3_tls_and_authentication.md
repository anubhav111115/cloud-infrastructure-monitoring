# Phase 3.3 — TLS Certificate & API Authentication Specification

**Scope:** Cryptographic controls, CA key isolation, certificate trust chain, and Bearer token lifecycle  
**Status:** FULLY SPECIFIED & HARDENED (Ready for Deployment Execution)  

---

## 1. Zero-Trust Cryptographic Principles

Under strict production security rules:
- **`rejectUnauthorized: false` is STRICTLY PROHIBITED.** The Node.js application will NEVER bypass TLS certificate verification.
- Plaintext HTTP transports across instances are PROHIBITED for telemetry transfer.
- The telemetry client must authenticate the server certificate against a trusted private CA certificate.
- The Root CA private key must NEVER be exposed to unprivileged service accounts or distributed across hosts.

---

## 2. TLS Architecture & Key Hierarchy (TASK 2)

Because the telemetry agent communicates across internal VPC private IPs (`172.31.12.154`), public Certificate Authorities (e.g. Let's Encrypt) cannot issue certificates for RFC 1918 private IPs without complex DNS-01 challenges on private Route 53 zones.

```
+---------------------------------------------------------------------------------+
|                               MANAGEMENT EC2 (172.31.12.154)                    |
|                                                                                 |
|  [Root CA Private Key]               [Agent Private Key]                        |
|  /etc/cloudops/ca/cloudops_ca.key    /etc/cloudops/certs/telemetry_agent.key     |
|  Owner: root:root (0400)             Owner: root:cloudops-telemetry (0640)      |
|  * Inaccessible to agent service *    * Readable only by service user *         |
|             |                                     |                             |
|             v                                     v                             |
|  [Root CA Certificate] ------------> [Agent Server Certificate]                 |
|  /etc/cloudops/certs/cloudops_ca.crt  /etc/cloudops/certs/telemetry_agent.crt   |
|  (Public, 0644)                      (Public SAN, 0644)                         |
+---------------------------------------------------|-----------------------------+
                                                    | (Private VPC HTTPS)
                                                    v
+---------------------------------------------------------------------------------+
|                               APPLICATION EC2 (172.31.39.58)                   |
|                                                                                 |
|  [Trusted CA Bundle]                                                            |
|  /etc/cloudops/certs/telemetry_ca.crt (Public cloudops_ca.crt copy, 0644)       |
|  Node.js: https.Agent({ ca: ..., rejectUnauthorized: true })                    |
+---------------------------------------------------------------------------------+
```

### 2.1 CA Private Key Isolation Guarantee
1. **Root CA Private Key (`cloudops_ca.key`):**
   - Generated and retained strictly on Management EC2.
   - Stored in a dedicated root-only directory: `/etc/cloudops/ca/` (mode `0700` owned by `root:root`).
   - File permissions: mode `0400` owned by `root:root`.
   - **Crucial:** The unprivileged `cloudops-telemetry` service user has **zero read or traversal access** to `/etc/cloudops/ca/`.
   - The Root CA key **NEVER leaves the Management EC2** and is NEVER copied to Application EC2.

2. **Telemetry Agent Server Key & Certificate:**
   - Private key: `/etc/cloudops/certs/telemetry_agent.key` (mode `0640` owned by `root:cloudops-telemetry`).
   - Certificate: `/etc/cloudops/certs/telemetry_agent.crt` (mode `0644` owned by `root:cloudops-telemetry`).
   - Contains Subject Alternative Names (SAN) for:
     - `IP:172.31.12.154`
     - `DNS:ip-172-31-12-154.ec2.internal`
     - `DNS:puppet`

3. **Application EC2 Certificate Distribution:**
   - Only the public CA certificate (`cloudops_ca.crt`) is securely copied to Application EC2 at `/etc/cloudops/certs/telemetry_ca.crt` (mode `0644`).
   - Node.js backend specifies `TELEMETRY_CA_CERT=/etc/cloudops/certs/telemetry_ca.crt`.
   - Node native `https.Agent` enforces `rejectUnauthorized: true`.

---

## 3. Exact OpenSSL Commands for Generation & Isolation

Run on Management EC2 (`172.31.12.154`) with `sudo`:

```bash
# 1. Create secure directory structure
sudo mkdir -p /etc/cloudops/ca
sudo mkdir -p /etc/cloudops/certs

# Restrict CA directory to root only
sudo chown root:root /etc/cloudops/ca
sudo chmod 700 /etc/cloudops/ca

# Restrict certs directory to service user
sudo chown root:cloudops-telemetry /etc/cloudops/certs
sudo chmod 750 /etc/cloudops/certs

# 2. Generate CloudOps Private Root CA (4096-bit RSA)
sudo openssl genrsa -out /etc/cloudops/ca/cloudops_ca.key 4096
sudo chmod 400 /etc/cloudops/ca/cloudops_ca.key
sudo chown root:root /etc/cloudops/ca/cloudops_ca.key

sudo openssl req -x509 -new -nodes -key /etc/cloudops/ca/cloudops_ca.key -sha256 -days 365 \
  -out /etc/cloudops/certs/cloudops_ca.crt \
  -subj "/C=US/ST=Virginia/L=Ashburn/O=CloudOps/OU=Security/CN=CloudOps-Internal-Root-CA"
sudo chmod 644 /etc/cloudops/certs/cloudops_ca.crt

# 3. Generate Agent Private Key
sudo openssl genrsa -out /etc/cloudops/certs/telemetry_agent.key 2048
sudo chown root:cloudops-telemetry /etc/cloudops/certs/telemetry_agent.key
sudo chmod 640 /etc/cloudops/certs/telemetry_agent.key

# 4. Create OpenSSL SAN configuration file
cat << 'EOF' > /tmp/san.cnf
[req]
default_bits = 2048
prompt = no
default_md = sha256
req_extensions = req_ext
distinguished_name = dn

[dn]
C = US
ST = Virginia
L = Ashburn
O = CloudOps
OU = Telemetry
CN = 172.31.12.154

[req_ext]
subjectAltName = @alt_names

[alt_names]
IP.1 = 172.31.12.154
DNS.1 = ip-172-31-12-154.ec2.internal
DNS.2 = puppet
EOF

# 5. Generate Certificate Signing Request (CSR) with SAN
openssl req -new -key /etc/cloudops/certs/telemetry_agent.key -out /tmp/telemetry_agent.csr -config /tmp/san.cnf

# 6. Sign Agent Certificate with Root CA
sudo openssl x509 -req -in /tmp/telemetry_agent.csr \
  -CA /etc/cloudops/certs/cloudops_ca.crt \
  -CAkey /etc/cloudops/ca/cloudops_ca.key \
  -CAcreateserial -out /etc/cloudops/certs/telemetry_agent.crt \
  -days 365 -sha256 \
  -extfile /tmp/san.cnf -extensions req_ext

# Set restrictive permissions on agent certificate
sudo chown root:cloudops-telemetry /etc/cloudops/certs/telemetry_agent.crt
sudo chmod 644 /etc/cloudops/certs/telemetry_agent.crt

# Clean up temporary CSR and SAN config
rm -f /tmp/telemetry_agent.csr /tmp/san.cnf
```

---

## 4. API Authentication & Token Lifecycle

### 4.1 Token Generation
Generate a cryptographically random 256-bit (64 hex characters) shared secret:
```bash
# Generated on administrative workstation:
openssl rand -hex 32
# Output format: 64-character hexadecimal string
```

### 4.2 Storage Security
- **Management EC2:** Stored in `/etc/cloudops/telemetry.env` owned by `root:cloudops-telemetry` with `chmod 600`.
- **Application EC2:** Stored in `/etc/cloudops/backend.env` owned by `root:cloudops-backend` with `chmod 600`.
- **Never Committed:** `.env` files are strictly excluded via `.gitignore`.
- **Never Logged:** Sanitized by `sanitizeErrorMessage()` in backend persistence and filtered in python `log_message`.

### 4.3 Validation & Comparison Security
- Validated via `secrets.compare_digest(token, API_KEY)` to protect against timing-attack token extraction.
- Fails closed: If `TELEMETRY_API_KEY` is unset or shorter than 16 characters, the agent terminates at startup (`sys.exit(1)`).
- Rejection: Requests missing `Authorization: Bearer <TOKEN>` or with mismatched tokens immediately receive `401 Unauthorized`.
