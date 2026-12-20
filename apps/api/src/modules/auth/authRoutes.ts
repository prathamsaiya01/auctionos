import { Router } from 'express';
import { AuthController } from './authController';
import { authenticate } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';

const router = Router();

const loginRateLimiter = createRateLimiter({
  name: 'auth-login',
  windowMs: 10 * 60 * 1000,
  maxRequests: 25,
  keyByEmail: true
});

const passwordRateLimiter = createRateLimiter({
  name: 'auth-password',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15
});

router.post('/register', AuthController.register);
router.post('/login', loginRateLimiter, AuthController.login);
router.post('/change-password', authenticate, passwordRateLimiter, AuthController.changePassword);
router.get('/me', authenticate, AuthController.me);

export default router;
