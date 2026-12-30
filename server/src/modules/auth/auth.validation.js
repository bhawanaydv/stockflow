import { z } from 'zod';
import { email, name, newPassword, phone } from '../users/users.validation.js';

export const registerSchema = z.strictObject({ name, email, password: newPassword, phone: phone.optional() });

// Password rules are not checked here: login should only say "right" or "wrong".
export const loginSchema = z.strictObject({ email, password: z.string().min(1, 'is required').max(1000) });
