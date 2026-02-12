import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  facebookUserId: string;
  email?: string;
  name?: string;
  accessToken: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema: Schema = new Schema(
  {
    facebookUserId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    email: {
      type: String,
    },
    name: {
      type: String,
    },
    accessToken: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IUser>('User', UserSchema);

