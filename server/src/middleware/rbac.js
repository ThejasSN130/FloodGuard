import jwt from 'jsonwebtoken';
import { User } from '../models.js';

export function normalizeRole(role) {
  return role === 'citizen' ? 'user' : role;
}

export async function authenticate(req, res, next) {
  let payload;
  try {
    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) return res.status(503).json({ error: 'Authentication is not configured' });
    const token = req.cookies?.floodguard_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    payload = jwt.verify(token, secret);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Account not found' });
    if (user.accountStatus === 'Pending') return res.status(403).json({ error: 'This account is awaiting authority approval' });
    if (user.accountStatus === 'Suspended' || user.verificationStatus === 'Rejected') {
      return res.status(403).json({ error: 'This account is not currently allowed to sign in' });
    }
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function allowRoles(...roles) {
  const allowed = new Set(roles.map(normalizeRole));
  return (req, res, next) => {
    if (!allowed.has(normalizeRole(req.user?.role))) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    return next();
  };
}
