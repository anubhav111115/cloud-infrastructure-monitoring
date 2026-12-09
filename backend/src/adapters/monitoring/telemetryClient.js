// backend/src/adapters/monitoring/telemetryClient.js
// Secure HTTPS client for communicating with the Management EC2 Telemetry Agent (172.31.12.154:9090)
//
// SECURITY DESIGN:
// - Strictly validates TLS certificates (rejectUnauthorized: true enforced; never bypassed).
// - Supports private CA certificate loading via TELEMETRY_CA_CERT.
// - Transmits credentials via standard Bearer authorization header.
// - Enforces connection and read timeouts (5000ms default).
// - Redacts secrets and authorization headers from error messages and logs.

import https from 'https';
import fs from 'fs';
import { URL } from 'url';

const DEFAULT_BASE_URL = 'https://172.31.12.154:9090';
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * Creates an HTTPS Agent with strict certificate verification.
 *
 * @returns {https.Agent}
 */
export function getHttpsAgent() {
  const caCertPath = process.env.TELEMETRY_CA_CERT;
  const agentOptions = {
    rejectUnauthorized: true, // NEVER false
    keepAlive: true,
  };

  if (caCertPath) {
    if (!fs.existsSync(caCertPath)) {
      throw new Error(`telemetryClient: TELEMETRY_CA_CERT file not found at path: ${caCertPath}`);
    }
    agentOptions.ca = fs.readFileSync(caCertPath);
  }

  return new https.Agent(agentOptions);
}

/**
 * Fetch raw telemetry from the Management EC2 agent.
 *
 * @param {string} endpointPath - e.g. '/nagios/status' or '/puppet/summary'
 * @param {object} [options]
 * @param {string} [options.baseUrl]
 * @param {string} [options.apiKey]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<string>} raw telemetry text
 */
export function fetchRemoteTelemetry(endpointPath, options = {}) {
  return new Promise((resolve, reject) => {
    const baseUrl = options.baseUrl || process.env.TELEMETRY_BASE_URL || DEFAULT_BASE_URL;
    const apiKey = options.apiKey || process.env.TELEMETRY_API_KEY;
    const timeoutMs = options.timeoutMs || parseInt(process.env.TELEMETRY_TIMEOUT_MS || `${DEFAULT_TIMEOUT_MS}`, 10);

    if (!apiKey) {
      return reject(
        new Error('telemetryClient: TELEMETRY_API_KEY is not configured. Remote telemetry requires an API key.')
      );
    }

    let fullUrl;
    try {
      fullUrl = new URL(endpointPath, baseUrl);
    } catch (err) {
      return reject(new Error(`telemetryClient: Invalid telemetry URL configuration: ${err.message}`));
    }

    let agent;
    try {
      agent = getHttpsAgent();
    } catch (err) {
      return reject(err);
    }

    const requestOptions = {
      method: 'GET',
      agent,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'text/plain, text/yaml, application/json',
        'User-Agent': 'CloudOps-Backend/1.0',
      },
      timeout: timeoutMs,
    };

    const req = https.request(fullUrl, requestOptions, (res) => {
      let data = '';

      res.setEncoding('utf-8');
      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        if (res.statusCode === 200) {
          return resolve(data);
        }

        if (res.statusCode === 401) {
          return reject(new Error('telemetryClient: 401 Unauthorized from telemetry agent. Invalid TELEMETRY_API_KEY.'));
        }

        if (res.statusCode === 403) {
          return reject(new Error('telemetryClient: 403 Forbidden from telemetry agent.'));
        }

        if (res.statusCode === 404) {
          return reject(new Error(`telemetryClient: 404 Not Found for endpoint ${endpointPath}.`));
        }

        if (res.statusCode === 503) {
          return reject(new Error(`telemetryClient: 503 Service Unavailable: ${data || 'Telemetry source file unavailable'}`));
        }

        return reject(new Error(`telemetryClient: Unexpected HTTP ${res.statusCode} from telemetry agent: ${data}`));
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`telemetryClient: Connection timed out after ${timeoutMs}ms connecting to ${baseUrl}`));
    });

    req.on('error', (err) => {
      if (err.code === 'ECONNREFUSED') {
        return reject(
          new Error(`telemetryClient: Connection refused at ${baseUrl}. Ensure telemetry agent is running and Security Group permits port 9090.`)
        );
      }
      if (err.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || err.code === 'SELF_SIGNED_CERT_IN_CHAIN') {
        return reject(
          new Error(`telemetryClient: TLS verification failed: ${err.code}. Provide valid CA certificate via TELEMETRY_CA_CERT.`)
        );
      }
      reject(new Error(`telemetryClient: Network error connecting to telemetry agent: ${err.message}`));
    });

    req.end();
  });
}
