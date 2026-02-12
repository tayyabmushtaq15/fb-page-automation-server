import { Response } from 'express';
import Page from '../models/Page.model';
import { AuthRequest } from '../middlewares/auth.middleware';

export const getUserPages = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.userId;

    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const pages = await Page.find({ userId }).select('-pageAccessTokenEncrypted');

    res.json(pages);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch pages' });
  }
};

