import mongoose, { Schema, Document } from 'mongoose';

export enum PostStatus {
  PUBLISHED = 'published',
  FAILED = 'failed',
  SCHEDULED = 'scheduled',
}

export interface IPost extends Document {
  userId: mongoose.Types.ObjectId;
  pageId: mongoose.Types.ObjectId;
  title?: string;
  description?: string;
  link?: string;
  imageUrl?: string;
  facebookPostId?: string;
  status: PostStatus;
  scheduledAt?: Date;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const PostSchema: Schema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    pageId: {
      type: Schema.Types.ObjectId,
      ref: 'Page',
      required: true,
      index: true,
    },
    title: {
      type: String,
    },
    description: {
      type: String,
    },
    link: {
      type: String,
    },
    imageUrl: {
      type: String,
    },
    facebookPostId: {
      type: String,
    },
    status: {
      type: String,
      enum: Object.values(PostStatus),
      default: PostStatus.PUBLISHED,
      index: true,
    },
    scheduledAt: {
      type: Date,
    },
    publishedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IPost>('Post', PostSchema);

