import { Router } from 'express';
import { getUserPages } from '../controllers/pages.controller';
import { authenticate } from '../middlewares/auth.middleware';

const router = Router();

router.get('/', authenticate, getUserPages);

export default router;

