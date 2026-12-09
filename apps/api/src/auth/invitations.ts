import { env } from '../config';
import { generateOpaqueToken, hashToken } from './tokens';

export function createInvitationToken(): { token: string; tokenHash: string } {
  const token = generateOpaqueToken(32);
  return { token, tokenHash: hashToken(token) };
}

export function invitationLink(token: string): string {
  return `${env.WEB_URL.replace(/\/$/, '')}/invite/${token}`;
}
