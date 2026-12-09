import { loadEnvFiles } from '@virtuaops/config';

process.env.NODE_ENV = 'test';
loadEnvFiles(process.cwd());
