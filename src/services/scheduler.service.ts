import { postQueue } from '../config/bullmq';

export interface SchedulePostData {
  postId: string;
  pageId: string;
  title?: string;
  description?: string;
  link?: string;
  imagePath?: string;
  scheduledAt: Date;
}

export const schedulePost = async (data: SchedulePostData): Promise<void> => {
  const delay = data.scheduledAt.getTime() - Date.now();

  if (delay < 0) {
    throw new Error('Scheduled time must be in the future');
  }

  await postQueue.add(
    'publish-post',
    {
      postId: data.postId,
      pageId: data.pageId,
      title: data.title,
      description: data.description,
      link: data.link,
      imagePath: data.imagePath,
    },
    {
      delay,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000,
      },
    }
  );
};

