import { Router } from 'express';
import {
  initiateFacebookAuth,
  handleFacebookCallback,
  logout,
  getCurrentUser,
} from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth.middleware';

const router = Router();

router.get('/facebook', initiateFacebookAuth);
router.get('/callback', handleFacebookCallback);
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getCurrentUser);

export default router;

