import mongoose, { Schema, Document } from 'mongoose';

export interface IPage extends Document {
  userId: mongoose.Types.ObjectId;
  pageId: string;
  pageName: string;
  pageAccessTokenEncrypted: string;
  createdAt: Date;
  updatedAt: Date;
}

const PageSchema: Schema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    pageId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    pageName: {
      type: String,
      required: true,
    },
    pageAccessTokenEncrypted: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IPage>('Page', PageSchema);

