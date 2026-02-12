import { Router } from 'express';
import { createPost, getPostHistory } from '../controllers/posts.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { upload } from '../middlewares/upload.middleware';

const router = Router();

router.post('/', authenticate, upload.single('image'), createPost);
router.get('/', authenticate, getPostHistory);

export default router;

