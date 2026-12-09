import { query } from '../config/db.js';

export async function logAudit({ userId = null, action, details = null, ipAddress = null }) {
  try {
    await query(
      'INSERT INTO activity_logs (user_id, action, details, ip_address) VALUES (?, ?, ?, ?)',
      [userId, action, typeof details === 'string' ? details : JSON.stringify(details), ipAddress]
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}
