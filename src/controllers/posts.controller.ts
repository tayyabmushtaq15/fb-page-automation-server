import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import Page from '../models/Page.model';
import Post, { PostStatus } from '../models/Post.model';
import facebookService from '../services/facebook.service';
import { decryptToken } from '../services/encryption.service';
import { cleanupFile } from '../middlewares/upload.middleware';
import { schedulePost } from '../services/scheduler.service';
import path from 'path';
import fs from 'fs';

export const createPost = async (req: AuthRequest, res: Response): Promise<void> => {
  let tempImagePath: string | undefined;

  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { pageId, title, description, link, scheduledAt } = req.body;
    const file = req.file;

    // Validation
    if (!pageId) {
      res.status(400).json({ error: 'Page ID is required' });
      return;
    }

    if (!title && !description && !link && !file) {
      res.status(400).json({ error: 'At least one field (title, description, link, or image) is required' });
      return;
    }

    // Validate scheduledAt if provided
    let scheduledDate: Date | undefined;
    if (scheduledAt) {
      scheduledDate = new Date(scheduledAt);
      if (isNaN(scheduledDate.getTime())) {
        res.status(400).json({ error: 'Invalid scheduled date format' });
        return;
      }
      if (scheduledDate.getTime() <= Date.now()) {
        res.status(400).json({ error: 'Scheduled time must be in the future' });
        return;
      }
    }

    // Find page and verify ownership
    const page = await Page.findOne({ _id: pageId, userId });
    if (!page) {
      res.status(404).json({ error: 'Page not found or access denied' });
      return;
    }

    // Handle image storage for scheduled vs immediate posts
    let imagePath: string | undefined;
    let imageUrl: string | undefined;
    let scheduledImagePath: string | undefined;

    if (file) {
      if (scheduledDate) {
        // For scheduled posts, save to permanent location
        const scheduledDir = path.join(process.cwd(), 'uploads', 'scheduled');
        if (!fs.existsSync(scheduledDir)) {
          fs.mkdirSync(scheduledDir, { recursive: true });
        }
        const scheduledFileName = `scheduled-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`;
        scheduledImagePath = path.join(scheduledDir, scheduledFileName);
        fs.copyFileSync(path.join(process.cwd(), 'uploads', file.filename), scheduledImagePath);
        imageUrl = `/uploads/scheduled/${scheduledFileName}`;
        // Cleanup temp file
        cleanupFile(path.join(process.cwd(), 'uploads', file.filename));
      } else {
        // For immediate posts, use temp location
        imagePath = path.join(process.cwd(), 'uploads', file.filename);
        imageUrl = `/uploads/${file.filename}`;
      }
    }

    // Create post record
    const post = await Post.create({
      userId,
      pageId: page._id,
      title,
      description,
      link,
      imageUrl,
      status: scheduledDate ? PostStatus.SCHEDULED : PostStatus.PUBLISHED,
      scheduledAt: scheduledDate,
    });

    // If scheduled, queue the job
    if (scheduledDate) {
      try {
        await schedulePost({
          postId: post._id.toString(),
          pageId: page._id.toString(),
          title,
          description,
          link,
          imagePath: scheduledImagePath,
          scheduledAt: scheduledDate,
        });

        res.status(201).json({
          message: 'Post scheduled successfully',
          post: {
            id: post._id,
            status: post.status,
            scheduledAt: post.scheduledAt,
          },
        });
        return;
      } catch (scheduleError: any) {
        // If scheduling fails, update post status and cleanup
        post.status = PostStatus.FAILED;
        await post.save();
        if (scheduledImagePath) {
          cleanupFile(scheduledImagePath);
        }
        console.error('Scheduling error:', scheduleError);
        res.status(500).json({
          error: 'Failed to schedule post',
          details: scheduleError.message,
        });
        return;
      }
    }

    // For immediate posts, continue with existing logic
    // Decrypt page access token
    let pageAccessToken: string;
    try {
      pageAccessToken = decryptToken(page.pageAccessTokenEncrypted);
    } catch (error) {
      res.status(500).json({ error: 'Failed to decrypt page access token' });
      return;
    }

    // Post to Facebook
    try {
      let facebookResponse;

      if (file) {
        // Post photo
        tempImagePath = path.join(process.cwd(), 'uploads', file.filename);
        const caption = [title, description].filter(Boolean).join('\n\n') || undefined;
        facebookResponse = await facebookService.postPhoto(
          page.pageId,
          pageAccessToken,
          tempImagePath,
          caption
        );

        // If link is provided, we need to post it separately or include in caption
        if (link) {
          // Post link separately to feed
          try {
            await facebookService.postToFeed(page.pageId, pageAccessToken, {
              message: link,
            });
          } catch (linkError) {
            console.error('Error posting link:', linkError);
          }
        }
      } else {
        // Post to feed
        const message = [title, description].filter(Boolean).join('\n\n') || undefined;
        facebookResponse = await facebookService.postToFeed(page.pageId, pageAccessToken, {
          message,
          link,
        });
      }

      // Update post with Facebook post ID
      post.facebookPostId = facebookResponse.id || facebookResponse.post_id;
      post.publishedAt = new Date();
      post.status = PostStatus.PUBLISHED;
      await post.save();

      res.status(201).json({
        message: 'Post published successfully',
        post: {
          id: post._id,
          facebookPostId: post.facebookPostId,
          status: post.status,
        },
      });
    } catch (facebookError: any) {
      // Update post status to failed
      post.status = PostStatus.FAILED;
      await post.save();

      console.error('Facebook API error:', facebookError);
      res.status(500).json({
        error: 'Failed to post to Facebook',
        details: facebookError.message,
      });
    } finally {
      // Cleanup uploaded file after processing
      if (tempImagePath) {
        cleanupFile(tempImagePath);
      }
    }
  } catch (error: any) {
    // Cleanup file on error
    if (tempImagePath) {
      cleanupFile(tempImagePath);
    }

    console.error('Create post error:', error);
    res.status(500).json({ error: error.message || 'Failed to create post' });
  }
};

export const getPostHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { pageId, status, limit = 50, skip = 0 } = req.query;

    const query: any = { userId };
    if (pageId) {
      query.pageId = pageId;
    }
    if (status) {
      query.status = status;
    }

    const posts = await Post.find(query)
      .populate('pageId', 'pageName pageId')
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .skip(Number(skip));

    const total = await Post.countDocuments(query);

    res.json({
      posts,
      total,
      limit: Number(limit),
      skip: Number(skip),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch post history' });
  }
};

