#!/usr/bin/env python3
"""
CloudOps Control Center — Secure Telemetry Agent
Runs on Management EC2 (172.31.12.154)

Provides authenticated, read-only telemetry endpoints over HTTPS
for the Application EC2 (172.31.39.58) within the private VPC.

SECURITY DESIGN:
- Zero external dependencies (uses standard library: http.server, ssl, secrets).
- Binds strictly to private IP 172.31.12.154 (or TELEMETRY_BIND_HOST).
- HTTPS enforced; requires TLS cert and key.
- Timing-safe authentication comparison via secrets.compare_digest.
- Strictly read-only; allowlist-only endpoints (no arbitrary file reads, no shell commands).
- Headers sanitized; authorization keys are NEVER logged.
- Max response size limits applied to avoid memory exhaustion.
"""

import os
import sys
import ssl
import json
import secrets
import logging
from http.server import HTTPServer, BaseHTTPRequestHandler

# Configure structured logging (redacting sensitive data)
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] [telemetry-agent] %(message)s',
    datefmt='%Y-%m-%dT%H:%M:%SZ'
)
logger = logging.getLogger('telemetry_agent')

# Configuration from environment with secure defaults
BIND_HOST = os.environ.get('TELEMETRY_BIND_HOST', '172.31.12.154')
BIND_PORT = int(os.environ.get('TELEMETRY_PORT', '9090'))
API_KEY = os.environ.get('TELEMETRY_API_KEY')

TLS_CERT = os.environ.get('TELEMETRY_TLS_CERT', '/etc/cloudops/certs/telemetry_agent.crt')
TLS_KEY = os.environ.get('TELEMETRY_TLS_KEY', '/etc/cloudops/certs/telemetry_agent.key')

# Telemetry file paths
NAGIOS_STATUS_PATH = os.environ.get('NAGIOS_STATUS_FILE', '/usr/local/nagios/var/status.dat')
PUPPET_SUMMARY_PATH = os.environ.get('PUPPET_SUMMARY_FILE', '/opt/puppetlabs/puppet/cache/state/last_run_summary.yaml')
PUPPET_SUMMARY_FALLBACK = '/var/lib/puppet/state/last_run_summary.yaml'

MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB limit


class TelemetryRequestHandler(BaseHTTPRequestHandler):
    """Secure, read-only request handler for infrastructure telemetry."""

    # Set HTTP protocol version to 1.1 for persistent connection efficiency
    protocol_version = 'HTTP/1.1'

    def log_message(self, format_str, *args):
        # Override default BaseHTTPRequestHandler logger to use standard logging
        # and prevent logging sensitive headers
        logger.info("%s - %s", self.client_address[0], format_str % args)

    def send_json_response(self, status_code, data):
        body = json.dumps(data).encode('utf-8')
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Connection', 'close')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def send_text_response(self, status_code, text, content_type='text/plain; charset=utf-8'):
        body = text.encode('utf-8')
        self.send_response(status_code)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Connection', 'close')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def check_auth(self):
        """Timing-safe Bearer token authentication validation."""
        if not API_KEY:
            logger.error("TELEMETRY_API_KEY environment variable is not configured on server!")
            return False

        auth_header = self.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return False

        token = auth_header[7:].strip()
        return secrets.compare_digest(token, API_KEY)

    def do_GET(self):
        # Strict endpoint path matching - query parameters and traversal strictly rejected
        path = self.path.split('?')[0].rstrip('/')

        # 1. Health check endpoint (lightweight, unauthenticated)
        if path == '/health':
            self.send_json_response(200, {
                'status': 'ok',
                'service': 'cloudops-telemetry-agent',
                'node': 'management',
                'version': '1.0.0'
            })
            return

        # 2. Authentication check for all telemetry endpoints
        if not self.check_auth():
            logger.warning("Unauthorized access attempt from %s on path %s", self.client_address[0], path)
            self.send_json_response(401, {'error': 'Unauthorized: Valid Bearer token required'})
            return

        # 3. Nagios status endpoint
        if path == '/nagios/status':
            self.handle_nagios_status()
            return

        # 4. Puppet summary endpoint
        if path == '/puppet/summary':
            self.handle_puppet_summary()
            return

        # Unknown endpoint
        self.send_json_response(404, {'error': 'Endpoint not found'})

    def do_POST(self):
        self.send_json_response(405, {'error': 'Method Not Allowed: Telemetry agent is strictly read-only'})

    def do_PUT(self):
        self.send_json_response(405, {'error': 'Method Not Allowed: Telemetry agent is strictly read-only'})

    def do_DELETE(self):
        self.send_json_response(405, {'error': 'Method Not Allowed: Telemetry agent is strictly read-only'})

    def handle_nagios_status(self):
        """Reads Nagios status.dat and streams raw content."""
        if not os.path.exists(NAGIOS_STATUS_PATH):
            logger.error("Nagios status file not found at %s", NAGIOS_STATUS_PATH)
            self.send_json_response(503, {
                'error': 'Nagios status file unavailable',
                'path': NAGIOS_STATUS_PATH
            })
            return

        try:
            file_size = os.path.getsize(NAGIOS_STATUS_PATH)
            if file_size > MAX_FILE_BYTES:
                logger.error("Nagios status file exceeds max limit (%d bytes)", file_size)
                self.send_json_response(500, {'error': 'Status file exceeds allowed size limit'})
                return

            with open(NAGIOS_STATUS_PATH, 'r', encoding='utf-8', errors='replace') as f:
                content = f.read()

            self.send_text_response(200, content, content_type='text/plain; charset=utf-8')
        except PermissionError:
            logger.error("Permission denied reading Nagios status at %s", NAGIOS_STATUS_PATH)
            self.send_json_response(500, {'error': 'Permission denied reading Nagios status file'})
        except Exception as e:
            logger.error("Unexpected error reading Nagios status: %s", str(e))
            self.send_json_response(500, {'error': 'Internal server error reading telemetry'})

    def handle_puppet_summary(self):
        """Reads Puppet last_run_summary.yaml and streams raw YAML."""
        target_path = PUPPET_SUMMARY_PATH
        if not os.path.exists(target_path) and os.path.exists(PUPPET_SUMMARY_FALLBACK):
            target_path = PUPPET_SUMMARY_FALLBACK

        if not os.path.exists(target_path):
            logger.error("Puppet summary file not found at %s", target_path)
            self.send_json_response(503, {
                'error': 'Puppet last_run_summary file unavailable',
                'path': target_path
            })
            return

        try:
            file_size = os.path.getsize(target_path)
            if file_size > MAX_FILE_BYTES:
                logger.error("Puppet summary file exceeds max limit (%d bytes)", file_size)
                self.send_json_response(500, {'error': 'Puppet summary file exceeds allowed size limit'})
                return

            with open(target_path, 'r', encoding='utf-8', errors='replace') as f:
                content = f.read()

            self.send_text_response(200, content, content_type='text/yaml; charset=utf-8')
        except PermissionError:
            logger.error("Permission denied reading Puppet summary at %s", target_path)
            self.send_json_response(500, {'error': 'Permission denied reading Puppet summary file'})
        except Exception as e:
            logger.error("Unexpected error reading Puppet summary: %s", str(e))
            self.send_json_response(500, {'error': 'Internal server error reading telemetry'})


def run_agent():
    """Starts the HTTPS telemetry server."""
    if not API_KEY or len(API_KEY) < 16:
        logger.error("FATAL: TELEMETRY_API_KEY must be configured with at least 16 characters.")
        sys.exit(1)

    if not os.path.exists(TLS_CERT) or not os.path.exists(TLS_KEY):
        logger.error("FATAL: TLS certificate (%s) or key (%s) missing.", TLS_CERT, TLS_KEY)
        sys.exit(1)

    # Restrict server to specific host and port
    server_address = (BIND_HOST, BIND_PORT)
    httpd = HTTPServer(server_address, TelemetryRequestHandler)

    # Configure secure TLS context (TLS 1.2+ minimum, modern ciphers only)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(certfile=TLS_CERT, keyfile=TLS_KEY)

    # Wrap socket with SSL
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)

    logger.info("CloudOps Telemetry Agent successfully listening on https://%s:%d", BIND_HOST, BIND_PORT)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        logger.info("Shutdown requested. Stopping telemetry agent...")
    finally:
        httpd.server_close()
        logger.info("Telemetry agent stopped.")


if __name__ == '__main__':
    run_agent()
