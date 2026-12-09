#!/usr/bin/env python3
"""Read-only Nagios telemetry endpoint for the Management EC2 host."""
import json
import logging
import os
import secrets
import ssl
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BIND_HOST = os.environ.get("TELEMETRY_BIND_HOST", "172.31.12.154")
try:
    BIND_PORT = int(os.environ.get("TELEMETRY_BIND_PORT", "9090"))
except ValueError:
    BIND_PORT = -1
API_KEY = os.environ.get("TELEMETRY_API_KEY", "")
TLS_CERT = os.environ.get("TELEMETRY_TLS_CERT", "/etc/cloudops/certs/telemetry_agent.crt")
TLS_KEY = os.environ.get("TELEMETRY_TLS_KEY", "/etc/cloudops/certs/telemetry_agent.key")
NAGIOS_STATUS_PATH = os.environ.get("NAGIOS_STATUS_PATH", "/usr/local/nagios/var/status.dat")
MAX_FILE_BYTES = 10 * 1024 * 1024
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] [telemetry-agent] %(message)s")
log = logging.getLogger("telemetry_agent")

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # Do not log headers, query strings, or request bodies (which could contain secrets).
        log.info("client=%s request=%s", self.client_address[0], self.command)

    def reply(self, status, payload, content_type="application/json; charset=utf-8"):
        body = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.partition("?")[0]
        if path == "/health":
            self.reply(200, {"status": "ok", "service": "cloudops-telemetry-agent", "node": "management"})
            return
        if path != "/nagios/status":
            self.reply(404, {"error": "Not found"})
            return
        supplied = self.headers.get("Authorization", "")
        token = supplied[7:].strip() if supplied.startswith("Bearer ") else ""
        if not API_KEY or not secrets.compare_digest(token, API_KEY):
            self.reply(401, {"error": "Unauthorized"})
            return
        try:
            with open(NAGIOS_STATUS_PATH, "rb") as stream:
                content = stream.read(MAX_FILE_BYTES + 1)
            if len(content) > MAX_FILE_BYTES:
                self.reply(413, {"error": "Nagios status file exceeds 10 MB limit"})
            else:
                self.reply(200, content, "text/plain; charset=utf-8")
        except FileNotFoundError:
            self.reply(503, {"error": "Nagios status file unavailable"})
        except PermissionError:
            self.reply(503, {"error": "Nagios status file is not readable"})
        except OSError:
            log.exception("Nagios status read failed")
            self.reply(500, {"error": "Internal telemetry error"})

    def _method_not_allowed(self):
        self.reply(405, {"error": "Method not allowed"})
    do_POST = _method_not_allowed
    do_PUT = _method_not_allowed
    do_PATCH = _method_not_allowed
    do_DELETE = _method_not_allowed
    do_OPTIONS = _method_not_allowed
    do_HEAD = _method_not_allowed

    def send_error(self, code, message=None, explain=None):
        if code == 501:
            self.reply(405, {"error": "Method not allowed"})
        else:
            self.reply(code, {"error": "Request rejected"})


def main():
    if BIND_HOST != "172.31.12.154" or BIND_PORT != 9090:
        log.error("Telemetry listener must bind to 172.31.12.154:9090")
        return 2
    if len(API_KEY) < 32:
        log.error("TELEMETRY_API_KEY must contain at least 32 characters")
        return 2
    if not os.path.isfile(TLS_CERT) or not os.path.isfile(TLS_KEY):
        log.error("TLS certificate or private key is unavailable")
        return 2
    try:
        server = ThreadingHTTPServer((BIND_HOST, BIND_PORT), Handler)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(TLS_CERT, TLS_KEY)
        server.socket = context.wrap_socket(server.socket, server_side=True)
    except OSError:
        log.exception("Unable to bind telemetry listener")
        return 2
    except ssl.SSLError:
        log.exception("Unable to initialize TLS")
        return 2
    log.info("Listening on https://%s:%d", BIND_HOST, BIND_PORT)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0

if __name__ == "__main__":
    sys.exit(main())
