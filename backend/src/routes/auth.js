import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  setupStatus,
  setup,
  login,
  logout,
  logoutAll,
  refresh,
  me,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
} from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 200 : 20,
  message: { message: 'Too many authentication attempts, please try again later.' },
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 100 : 5,
  message: { message: 'Too many password reset requests, please try again later.' },
});

router.get('/setup-status', setupStatus);
router.post('/setup', setup);
router.post('/login', authLimiter, login);
router.post('/logout', protect, logout);
router.post('/logout-all', protect, logoutAll);
router.post('/refresh', refresh);
router.get('/me', protect, me);
router.put('/change-password', protect, changePassword);
router.post('/forgot-password', resetLimiter, forgotPassword);
router.post('/reset-password', resetLimiter, resetPassword);
router.post('/verify-email', verifyEmail);
router.post('/resend-verification', resetLimiter, resendVerification);

export default router;
