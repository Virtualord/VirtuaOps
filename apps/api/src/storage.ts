import { createObjectStorage } from '@virtuaops/storage';
import { env, storageRoot } from './config';

export const storage = createObjectStorage({
  driver: env.STORAGE_DRIVER,
  localRoot: storageRoot,
  region: env.S3_REGION,
  bucket: env.S3_BUCKET,
  endpoint: env.S3_ENDPOINT,
  accessKeyId: env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.S3_SECRET_ACCESS_KEY,
});
