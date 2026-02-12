import { Queue, Worker } from 'bullmq';
import redisClient from './redis';
import facebookService from '../services/facebook.service';
import { decryptToken } from '../services/encryption.service';
import Page from '../models/Page.model';
import Post, { PostStatus } from '../models/Post.model';

export const postQueue = new Queue('post-scheduler', {
  connection: redisClient,
});

// Worker to process scheduled posts
export const postWorker = new Worker(
  'post-scheduler',
  async (job) => {
    const { postId, pageId, title, description, link, imagePath } = job.data;

    try {
      // Find post and page
      const post = await Post.findById(postId);
      const page = await Page.findById(pageId);

      if (!post || !page) {
        throw new Error('Post or page not found');
      }

      // Decrypt page access token
      const pageAccessToken = decryptToken(page.pageAccessTokenEncrypted);

      // Post to Facebook
      let facebookResponse;
      if (imagePath) {
        const caption = [title, description].filter(Boolean).join('\n\n') || undefined;
        facebookResponse = await facebookService.postPhoto(
          page.pageId,
          pageAccessToken,
          imagePath,
          caption
        );

        if (link) {
          await facebookService.postToFeed(page.pageId, pageAccessToken, {
            message: link,
          });
        }
      } else {
        const message = [title, description].filter(Boolean).join('\n\n') || undefined;
        facebookResponse = await facebookService.postToFeed(page.pageId, pageAccessToken, {
          message,
          link,
        });
      }

      // Update post
      post.facebookPostId = facebookResponse.id || facebookResponse.post_id;
      post.publishedAt = new Date();
      post.status = PostStatus.PUBLISHED;
      await post.save();

      // Cleanup scheduled image if it exists
      if (imagePath && require('fs').existsSync(imagePath)) {
        require('fs').unlinkSync(imagePath);
        console.log('Cleaned up scheduled image:', imagePath);
      }

      return { success: true, facebookPostId: post.facebookPostId };
    } catch (error: any) {
      // Update post status to failed
      const post = await Post.findById(postId);
      if (post) {
        post.status = PostStatus.FAILED;
        await post.save();
      }

      throw error;
    }
  },
  {
    connection: redisClient,
  }
);

postWorker.on('completed', (job) => {
  console.log(`Job ${job.id} completed successfully`);
});

postWorker.on('failed', (job, err) => {
  console.error(`Job ${job?.id} failed:`, err);
});

