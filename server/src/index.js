import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { body, validationResult } from 'express-validator';
import { Alert, Assistance, Confirmation, PhoneVerification, Report, Shelter, User } from './models.js';
import { hasValidAuthorityEnrollmentSecret } from './authority-enrollment.js';
import { normalizeIndianPhone } from './phone.js';
import { askGanga, hashImage, removeUpload, scoreReport, screenImage, sendPhoneOtp, transcribeGangaAudio, verifyPhoneOtp } from './services.js';
import floodRouter from './routes/flood.js';
import evacuationRouter from './routes/evacuation.js';
import whatsappRouter from './routes/whatsapp.js';
import { startLiveDataIngestion } from './services/liveDataIngestion.js';
import { sendWelcomeWhatsApp, startWhatsAppAgent } from './services/whatsappAgent.js';

const app = express();
const port = Number(process.env.PORT || 5000);
const jwtSecret = process.env.JWT_SECRET;
const uploadDir = path.resolve('uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const privateUploadDir = path.resolve('private-uploads');
fs.mkdirSync(privateUploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^(image\/(jpeg|png|webp)|video\/(mp4|webm|quicktime))$/.test(file.mimetype)) return cb(null, true);
    return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
  }
});
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^audio\/(webm|mp4|ogg|wav|mpeg|aac|x-m4a)(;|$)/.test(file.mimetype)) return cb(null, true);
    return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
  }
});
const verificationUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^(application\/pdf|image\/(jpeg|png))$/.test(file.mimetype)) return cb(null, true);
    return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
  }
});

if (!jwtSecret || jwtSecret.length < 32) {
  console.error('JWT_SECRET must be set to a random value of at least 32 characters.');
  process.exit(1);
}

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb', verify: (req, _res, buffer) => { req.rawBody = Buffer.from(buffer); } }));
app.use(cookieParser());
app.use('/uploads', express.static(uploadDir, { maxAge: '1h' }));
const rateLimitHandler = message => (_req, res) => res.status(429).json({ error: message });
app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rateLimitHandler('Too many authentication attempts. Please wait 15 minutes before trying again.')
}));
const authorityRegistrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: rateLimitHandler('Too many authority signup attempts. Please wait 15 minutes before trying again.')
});
const limitAuthorityRegistration = (req, res, next) => req.body?.role === 'authority'
  ? authorityRegistrationLimiter(req, res, next)
  : next();

const auth = async (req, res, next) => {
  let payload;
  try {
    const token = req.cookies?.floodguard_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    payload = jwt.verify(token, jwtSecret);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  try {
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Account not found' });
    if (user.accountStatus === 'Pending') return res.status(403).json({ error: 'This account is awaiting authority approval' });
    if (user.accountStatus === 'Suspended' || user.verificationStatus === 'Rejected') return res.status(403).json({ error: 'This account is not currently allowed to sign in' });
    req.user = user;
    return next();
  } catch (error) { return next(error); }
};

const allow = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Insufficient permissions' });
  return next();
};

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: errors.array()[0].msg });
  return next();
};

const issueToken = user => jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
const setAuthCookie = (res, token) => res.cookie('floodguard_token', token, {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000
});
const publicUser = user => {
  const profile = user.profile?.toObject ? user.profile.toObject() : { ...(user.profile || {}) };
  delete profile.departmentDocumentPath;
  delete profile.certificateDocumentPath;
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone || '',
    phoneVerifiedAt: user.phoneVerifiedAt, role: user.role, language: user.language,
    notificationsEnabled: user.notificationsEnabled, smsNotificationsEnabled: user.smsNotificationsEnabled,
    whatsappConsent: user.whatsappConsent, whatsappNotificationsEnabled: user.whatsappNotificationsEnabled,
    alertPreferences: user.alertPreferences, registeredLocation: user.registeredLocation,
    accountStatus: user.accountStatus, verificationStatus: user.verificationStatus,
    isDemo: user.isDemo,
    address: user.address, currentLocation: user.currentLocation, profile,
    profilePictureUrl: user.profilePictureUrl, savedLocations: user.savedLocations
  };
};
const getCounts = ids => Confirmation.aggregate([{ $match: { report: { $in: ids } } }, { $group: { _id: '$report', count: { $sum: 1 } } }]);
const serializeReports = async reports => {
  const counts = await getCounts(reports.map(report => report._id));
  const countMap = new Map(counts.map(item => [String(item._id), item.count]));
  return reports.map(report => {
    const item = report.toObject();
    item.confirmationCount = countMap.get(String(report._id)) || 0;
    item.credibility = scoreReport(report, item.confirmationCount);
    return item;
  });
};

app.get('/api/health', (_req, res) => res.json({ ok: true, database: mongoose.connection.readyState === 1 }));
app.use('/api/flood', floodRouter);
app.use('/api/evacuation', evacuationRouter);
app.use('/api/whatsapp', whatsappRouter);

app.post('/api/auth/otp/send', rateLimit({ windowMs: 10 * 60 * 1000, limit: 6, standardHeaders: 'draft-7', legacyHeaders: false }), [
  body('phone').isString().custom(value => Boolean(normalizeIndianPhone(value))),
  validate
], async (req, res, next) => {
  const phone = normalizeIndianPhone(req.body.phone);
  try {
    const challenge = await PhoneVerification.findOne({ phone });
    if (challenge && Date.now() - challenge.lastSentAt.getTime() < 60_000) {
      return res.status(429).json({ error: 'Please wait before requesting another verification code' });
    }
    await sendPhoneOtp(phone);
    await PhoneVerification.findOneAndUpdate({ phone }, {
      $set: { lastSentAt: new Date(), verifiedAt: null, consumedAt: null, expiresAt: new Date(Date.now() + 10 * 60_000) }
    }, { upsert: true, new: true, setDefaultsOnInsert: true });
    return res.json({ message: 'Verification code sent' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Phone OTP send failed:', error.message);
    return res.status(502).json({ error: 'Could not send a verification code. Please try again later.' });
  }
});

app.post('/api/auth/otp/verify', rateLimit({ windowMs: 10 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false }), [
  body('phone').isString().custom(value => Boolean(normalizeIndianPhone(value))),
  body('otp').isString().matches(/^\d{4,8}$/),
  validate
], async (req, res, next) => {
  const phone = normalizeIndianPhone(req.body.phone);
  try {
    const challenge = await PhoneVerification.findOne({ phone, expiresAt: { $gt: new Date() }, consumedAt: null });
    if (!challenge) return res.status(400).json({ error: 'Request a new verification code and try again' });
    const verified = await verifyPhoneOtp(phone, req.body.otp);
    if (!verified) return res.status(400).json({ error: 'The verification code is incorrect or expired' });
    challenge.verifiedAt = new Date();
    await challenge.save();
    return res.json({ verified: true, phone });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Phone OTP verification failed:', error.message);
    return res.status(502).json({ error: 'Phone verification is temporarily unavailable. Please try again.' });
  }
});

app.post('/api/auth/register', verificationUpload.single('verificationDocument'), limitAuthorityRegistration, [
  body('name').trim().isLength({ min: 2, max: 80 }),
  body('email').trim().isEmail().normalizeEmail(),
  body('password').isLength({ min: 8, max: 100 }),
  body('phone').isString().custom(value => Boolean(normalizeIndianPhone(value))),
  body('role').optional().isIn(['citizen', 'authority', 'responder']).withMessage('Community volunteer registrations are unavailable'),
  body('language').optional().isIn(['en', 'hi', 'kn']),
  validate
], async (req, res, next) => {
  let savedDocumentPath;
  try {
    const requestedRole = req.body.role || 'citizen';
    const authorityEnrollmentSecret = process.env.AUTHORITY_ENROLLMENT_SECRET;
    if (requestedRole === 'authority') {
      if (!authorityEnrollmentSecret || Buffer.byteLength(authorityEnrollmentSecret, 'utf8') < 32) {
        return res.status(503).json({ error: 'Authority registration is not configured. Contact the administrator.' });
      }
      if (!hasValidAuthorityEnrollmentSecret(req.body.authoritySecret, authorityEnrollmentSecret)) {
        return res.status(403).json({ error: 'Invalid authority enrollment secret' });
      }
    }
    const phone = normalizeIndianPhone(req.body.phone);
    const address = {
      state: String(req.body.state || '').trim(), district: String(req.body.district || '').trim(),
      city: String(req.body.city || '').trim(), area: String(req.body.area || '').trim(),
      pincode: String(req.body.pincode || '').trim()
    };
    if (Object.values(address).some(value => !value) || !/^\d{6}$/.test(address.pincode)) {
      return res.status(400).json({ error: 'Enter state, district, city/town, locality, and a valid 6-digit PIN code' });
    }
    const requiredByRole = {
      authority: ['departmentName', 'designation', 'officialId', 'jurisdiction'],
      responder: ['organizationName', 'designation', 'responderId', 'emergencyContact', 'operatingState', 'operatingDistrict'],
      volunteer: ['emergencyContact', 'operatingState', 'operatingDistrict']
    };
    const profileFields = ['departmentName', 'designation', 'officialId', 'jurisdiction', 'organizationName', 'responderId', 'trainingDetails', 'emergencyContact', 'operatingState', 'operatingDistrict', 'volunteerExperience'];
    const profile = Object.fromEntries(profileFields.map(key => [key, String(req.body[key] || '').trim()]));
    for (const key of requiredByRole[requestedRole] || []) {
      if (!profile[key]) return res.status(400).json({ error: `Enter ${key.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`)}` });
    }
    const parseList = (value, allowed = null) => {
      let items = [];
      try { items = Array.isArray(value) ? value : JSON.parse(value || '[]'); } catch { return []; }
      return Array.isArray(items)
        ? [...new Set(items.filter(item => typeof item === 'string').map(item => item.trim()).filter(item => item && (!allowed || allowed.includes(item))))].slice(0, 20)
        : [];
    };
    profile.rescueServices = parseList(req.body.rescueServices, ['Water rescue', 'Medical first aid', 'Evacuation support', 'Search and rescue', 'Transportation assistance', 'Relief material distribution']);
    profile.areasOfInterest = parseList(req.body.areasOfInterest, ['Flood information gathering', 'Water-level updates', 'Blocked-road reporting', 'Damaged infrastructure reporting', 'Identifying affected households', 'Shelter availability updates', 'Food and water distribution coordination', 'Identifying people requiring assistance']);
    profile.areasWillingToCover = parseList(req.body.areasWillingToCover);
    profile.teamSize = Math.min(1000, Math.max(1, Number(req.body.teamSize) || 1));
    if (requestedRole === 'responder' && !profile.rescueServices.length) return res.status(400).json({ error: 'Select at least one rescue service' });
    if (requestedRole === 'volunteer' && !profile.areasOfInterest.length) return res.status(400).json({ error: 'Select at least one volunteer interest' });
    if (['authority', 'responder'].includes(requestedRole) && !req.file) return res.status(400).json({ error: 'Upload the required department ID or responder certificate document (PDF, JPG, or PNG, up to 5 MB)' });
    if (await User.exists({ phone })) return res.status(409).json({ error: 'An account with this mobile number already exists' });
    const password = await bcrypt.hash(req.body.password, 12);
    const requiresApproval = ['responder', 'volunteer'].includes(requestedRole);
    const latitude = Number(req.body.latitude), longitude = Number(req.body.longitude);
    const hasLocation = req.body.latitude !== '' && req.body.longitude !== '' && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    const registeredLocation = hasLocation ? {
      name: [address.area, address.city, address.district, address.state].filter(Boolean).join(', ').slice(0, 160),
      coordinates: [longitude, latitude],
      location: { type: 'Point', coordinates: [longitude, latitude] }
    } : undefined;
    if (req.file) {
      savedDocumentPath = path.join(privateUploadDir, `${crypto.randomUUID()}${path.extname(req.file.originalname).toLowerCase()}`);
      await fs.promises.writeFile(savedDocumentPath, req.file.buffer, { flag: 'wx' });
    }
    const user = await User.create({
      name: req.body.name, email: req.body.email, password, role: requestedRole, phone, phoneVerifiedAt: null,
      address, language: req.body.language || 'en',
      currentLocation: hasLocation ? { type: 'Point', coordinates: [longitude, latitude] } : undefined,
      registeredLocation,
      profile: {
        ...profile,
        departmentDocumentPath: requestedRole === 'authority' ? savedDocumentPath || '' : '',
        certificateDocumentPath: requestedRole === 'responder' ? savedDocumentPath || '' : ''
      },
      whatsappConsent: req.body.whatsappConsent === 'true',
      whatsappNotificationsEnabled: req.body.whatsappConsent === 'true' && req.body.whatsappNotificationsEnabled === 'true',
      accountStatus: requiresApproval ? 'Pending' : 'Active',
      verificationStatus: requiresApproval ? 'Pending' : 'Verified'
    });
    if (!requiresApproval) setAuthCookie(res, issueToken(user));
    return res.status(requiresApproval ? 202 : 201).json({
      user: publicUser(user), pendingApproval: requiresApproval,
      message: requiresApproval ? 'Your account is awaiting authority approval.' : undefined
    });
  } catch (error) {
    if (savedDocumentPath) await fs.promises.unlink(savedDocumentPath).catch(cleanupError => console.warn('Could not remove rejected verification document:', cleanupError.message));
    if (error.code === 11000) return res.status(409).json({ error: 'An account with this email or mobile number already exists' });
    return next(error);
  }
});

app.post('/api/auth/login', [
  body('email').trim().isEmail().normalizeEmail(),
  body('password').isString().isLength({ min: 1, max: 100 }),
  body('role').optional().isIn(['citizen', 'authority', 'responder']).withMessage('Community volunteer sign-in is unavailable'),
  validate
], async (req, res, next) => {
  try {
    const user = await User.findOne({ email: req.body.email }).select('+password');
    if (!user || !(await bcrypt.compare(req.body.password, user.password))) return res.status(401).json({ error: 'Email or password is incorrect' });
    if (user.role === 'volunteer') return res.status(403).json({ error: 'Community volunteer sign-in is unavailable' });
    if (req.body.role && user.role !== req.body.role) return res.status(403).json({ error: 'This account does not match the selected sign-in type' });
    if (user.accountStatus === 'Pending') return res.status(403).json({ error: 'This account is awaiting authority approval' });
    if (user.accountStatus === 'Suspended' || user.verificationStatus === 'Rejected') return res.status(403).json({ error: 'This account is not currently allowed to sign in' });
    setAuthCookie(res, issueToken(user));
    setImmediate(() => {
      void sendWelcomeWhatsApp(user).catch(error => {
        console.error(`WhatsApp welcome dispatch failed for user ${user.id}:`, error.message);
      });
    });
    return res.json({ user: publicUser(user) });
  } catch (error) { return next(error); }
});

app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('floodguard_token', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
  return res.json({ ok: true });
});
app.patch('/api/auth/me', auth, async (req, res, next) => {
  try {
    if (req.body.name !== undefined) {
      if (typeof req.body.name !== 'string' || req.body.name.trim().length < 2 || req.body.name.length > 80) return res.status(400).json({ error: 'Name must be 2–80 characters' });
      req.user.name = req.body.name.trim();
    }
    if (req.body.language !== undefined) {
      if (!['en', 'hi', 'kn'].includes(req.body.language)) return res.status(400).json({ error: 'Unsupported language' });
      req.user.language = req.body.language;
    }
    if (req.body.notificationsEnabled !== undefined) {
      if (typeof req.body.notificationsEnabled !== 'boolean') return res.status(400).json({ error: 'Notification preference must be true or false' });
      req.user.notificationsEnabled = req.body.notificationsEnabled;
    }
    if (req.body.address !== undefined) {
      if (!req.body.address || typeof req.body.address !== 'object' || Array.isArray(req.body.address)) return res.status(400).json({ error: 'Address must be an object' });
      for (const [field, maxLength] of Object.entries({ state: 80, district: 80, city: 80, area: 120, pincode: 6 })) {
        if (req.body.address[field] !== undefined) req.user.address[field] = String(req.body.address[field]).trim().slice(0, maxLength);
      }
      if (req.body.address.pincode !== undefined && !/^\d{6}$/.test(req.user.address.pincode)) return res.status(400).json({ error: 'PIN code must contain six digits' });
    }
    if (req.body.currentLocation !== undefined) {
      const { latitude, longitude } = req.body.currentLocation || {};
      if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude)) || Math.abs(Number(latitude)) > 90 || Math.abs(Number(longitude)) > 180) return res.status(400).json({ error: 'Valid latitude and longitude are required' });
      req.user.currentLocation = { type: 'Point', coordinates: [Number(longitude), Number(latitude)] };
    }
    if (req.body.smsNotificationsEnabled !== undefined) {
      if (typeof req.body.smsNotificationsEnabled !== 'boolean') return res.status(400).json({ error: 'SMS notification preference must be true or false' });
      req.user.smsNotificationsEnabled = req.body.smsNotificationsEnabled;
    }
    if (req.body.whatsappConsent !== undefined) {
      if (typeof req.body.whatsappConsent !== 'boolean') return res.status(400).json({ error: 'WhatsApp consent must be true or false' });
      req.user.whatsappConsent = req.body.whatsappConsent;
      if (!req.body.whatsappConsent) req.user.whatsappNotificationsEnabled = false;
    }
    if (req.body.whatsappNotificationsEnabled !== undefined) {
      if (typeof req.body.whatsappNotificationsEnabled !== 'boolean') return res.status(400).json({ error: 'WhatsApp notification preference must be true or false' });
      if (req.body.whatsappNotificationsEnabled && !req.user.whatsappConsent) return res.status(400).json({ error: 'WhatsApp consent is required before enabling notifications' });
      req.user.whatsappNotificationsEnabled = req.body.whatsappNotificationsEnabled;
    }
    await req.user.save();
    return res.json({ user: publicUser(req.user) });
  } catch (error) { return next(error); }
});

app.patch('/api/profiles/:role', auth, async (req, res, next) => {
  if (req.params.role !== req.user.role) return res.status(403).json({ error: 'You can only update your own role profile' });
  try {
    const addressFields = ['state', 'district', 'city', 'area', 'pincode'];
    if (req.body.address !== undefined) {
      if (!req.body.address || typeof req.body.address !== 'object' || Array.isArray(req.body.address)) return res.status(400).json({ error: 'Address must be an object' });
      for (const field of addressFields) {
        if (req.body.address[field] !== undefined) req.user.address[field] = String(req.body.address[field]).trim().slice(0, field === 'area' ? 120 : 80);
      }
      if (req.body.address.pincode !== undefined && !/^\d{6}$/.test(req.user.address.pincode)) return res.status(400).json({ error: 'PIN code must contain six digits' });
    }
    if (req.body.location !== undefined) {
      const { latitude, longitude } = req.body.location || {};
      if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude)) || Math.abs(Number(latitude)) > 90 || Math.abs(Number(longitude)) > 180) return res.status(400).json({ error: 'Valid latitude and longitude are required' });
      req.user.currentLocation = { type: 'Point', coordinates: [Number(longitude), Number(latitude)] };
    }
    const allowedByRole = {
      citizen: [],
      authority: ['departmentName', 'designation', 'officialId', 'jurisdiction'],
      responder: ['organizationName', 'designation', 'responderId', 'trainingDetails', 'emergencyContact', 'operatingState', 'operatingDistrict', 'rescueServices', 'teamSize', 'availability'],
      volunteer: ['emergencyContact', 'operatingState', 'operatingDistrict', 'areasWillingToCover', 'volunteerExperience', 'areasOfInterest', 'availability']
    };
    const allowedFields = allowedByRole[req.user.role] || [];
    for (const [field, value] of Object.entries(req.body.profile || {})) {
      if (!allowedFields.includes(field)) return res.status(400).json({ error: `Profile field '${field}' cannot be updated here` });
      if (['rescueServices', 'areasOfInterest', 'areasWillingToCover'].includes(field)) {
        if (!Array.isArray(value) || value.length > 20 || value.some(item => typeof item !== 'string')) return res.status(400).json({ error: `${field} must be a list of up to 20 text values` });
        req.user.profile[field] = value.map(item => item.trim().slice(0, 120));
      } else if (field === 'teamSize') {
        if (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 1000) return res.status(400).json({ error: 'Team size must be from 1 to 1000' });
        req.user.profile.teamSize = Number(value);
      } else if (field === 'availability') {
        if (!['Available', 'Busy', 'Unavailable'].includes(value)) return res.status(400).json({ error: 'Invalid availability status' });
        req.user.profile.availability = value;
      } else req.user.profile[field] = String(value).trim().slice(0, 1000);
    }
    await req.user.save();
    return res.json({ user: publicUser(req.user) });
  } catch (error) { return next(error); }
});

app.get('/api/authority/accounts/pending', auth, allow('authority'), async (_req, res, next) => {
  try {
    const users = await User.find({ role: { $in: ['authority', 'responder', 'volunteer'] }, accountStatus: 'Pending' }).sort({ createdAt: 1 }).limit(200);
    return res.json({ accounts: users.map(user => ({
      ...publicUser(user),
      hasVerificationDocument: Boolean(user.profile?.departmentDocumentPath || user.profile?.certificateDocumentPath)
    })) });
  } catch (error) { return next(error); }
});

app.get('/api/authority/accounts/:id/document', auth, allow('authority'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Account not found' });
    const storedPath = user.profile?.departmentDocumentPath || user.profile?.certificateDocumentPath;
    if (!storedPath) return res.status(404).json({ error: 'No verification document was provided' });
    const resolved = path.resolve(storedPath);
    if (!resolved.startsWith(`${privateUploadDir}${path.sep}`)) return res.status(400).json({ error: 'Invalid stored document path' });
    await fs.promises.access(resolved, fs.constants.R_OK);
    return res.download(resolved, `${user.role}-verification${path.extname(resolved)}`);
  } catch (error) { return next(error); }
});

app.patch('/api/authority/accounts/:id/status', auth, allow('authority'), [
  body('status').isIn(['Active', 'Rejected', 'Suspended']),
  validate
], async (req, res, next) => {
  if (String(req.user._id) === req.params.id) return res.status(400).json({ error: 'You cannot change your own account approval status' });
  try {
    const user = await User.findOne({ _id: req.params.id, role: { $in: ['authority', 'responder', 'volunteer'] } });
    if (!user) return res.status(404).json({ error: 'Pending team account not found' });
    user.accountStatus = req.body.status;
    user.verificationStatus = req.body.status === 'Active' ? 'Verified' : req.body.status === 'Rejected' ? 'Rejected' : user.verificationStatus;
    await user.save();
    return res.json({ user: publicUser(user) });
  } catch (error) { return next(error); }
});

app.get('/api/citizen/history', auth, allow('citizen'), async (req, res, next) => {
  try {
    const [reports, confirmations, assistance] = await Promise.all([
      Report.find({ reporter: req.user.id }).sort({ createdAt: -1 }).limit(200),
      Confirmation.find({ user: req.user.id }).populate('report').sort({ createdAt: -1 }).limit(200),
      Assistance.find({ requester: req.user.id }).sort({ createdAt: -1 }).limit(200)
    ]);
    return res.json({ reports: await serializeReports(reports), confirmations, assistance });
  } catch (error) { return next(error); }
});

app.get('/api/responder/assignments', auth, allow('responder'), async (req, res, next) => {
  try {
    const assignments = await Assistance.find({ assignee: req.user.id }).populate('requester', 'name').populate('assignee', 'name role').sort({ createdAt: -1 }).limit(200);
    return res.json({ assignments });
  } catch (error) { return next(error); }
});

app.get('/api/volunteer/tasks', auth, allow('volunteer'), async (req, res, next) => {
  try {
    const tasks = await Assistance.find({ $or: [{ assignee: req.user.id }, { assignee: null, status: 'Pending' }] }).populate('requester', 'name').populate('assignee', 'name role').sort({ createdAt: -1 }).limit(200);
    return res.json({ tasks });
  } catch (error) { return next(error); }
});

app.get('/api/volunteer/reports', auth, allow('volunteer'), async (req, res, next) => {
  try {
    const reports = await Report.find({ reporter: req.user.id }).populate('reporter', 'name role').sort({ createdAt: -1 }).limit(200);
    return res.json({ reports: await serializeReports(reports) });
  } catch (error) { return next(error); }
});

app.get('/api/dashboard', auth, async (_req, res, next) => {
  try {
    const [reports, assistance, shelters, alerts, pending] = await Promise.all([
      Report.countDocuments({ isDemo: { $ne: true } }),
      Assistance.countDocuments({ isDemo: { $ne: true }, status: { $nin: ['Completed', 'Cancelled'] } }),
      Shelter.countDocuments({ isDemo: { $ne: true }, status: { $ne: 'Full' } }),
      Alert.countDocuments({ isDemo: { $ne: true } }),
      Report.countDocuments({ isDemo: { $ne: true }, status: 'Pending' })
    ]);
    return res.json({ reports, activeIncidents: assistance, openShelters: shelters, alerts, pendingVerifications: pending });
  } catch (error) { return next(error); }
});

app.get('/api/team', auth, allow('authority'), async (_req, res, next) => {
  try {
    const members = await User.find({ role: { $in: ['responder', 'volunteer'] }, accountStatus: 'Active' }).sort({ name: 1 });
    return res.json({ members: members.map(publicUser) });
  } catch (error) { return next(error); }
});

app.get('/api/reports', auth, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status && ['Pending', 'Verified', 'Rejected', 'Resolved'].includes(req.query.status)) filter.status = req.query.status;
    if (req.query.mine === 'true') filter.reporter = req.user.id;
    if (req.query.lat && req.query.lng) {
      const lat = Number(req.query.lat), lng = Number(req.query.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return res.status(400).json({ error: 'Invalid coordinates' });
      filter.location = { $near: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: 50000 } };
    }
    const reports = await Report.find(filter).populate('reporter', 'name role').sort({ createdAt: -1 }).limit(200);
    return res.json({ reports: await serializeReports(reports) });
  } catch (error) { return next(error); }
});

app.post('/api/reports', auth, upload.single('media'), [
  body('description').trim().isLength({ min: 5, max: 500 }),
  body('severity').isIn(['Low', 'Moderate', 'High', 'Severe']),
  body('latitude').isFloat({ min: -90, max: 90 }),
  body('longitude').isFloat({ min: -180, max: 180 }),
  body('locationName').optional({ values: 'falsy' }).trim().isLength({ max: 120 }),
  validate
], async (req, res, next) => {
  if (!req.file && req.body.mediaRequired === 'true') return res.status(400).json({ error: 'Upload a photo or video' });
  try {
    let screening = { related: null, assessment: 'No image attached; manual review required' };
    let evidenceHash = '';
    let duplicateOf = null;
    if (req.file && req.file.mimetype.startsWith('image/')) {
      try { screening = await screenImage(req.file.path, req.file.mimetype, req.body.description); }
      catch (error) {
        console.error('Image screening failed:', error.message);
        screening.assessment = 'Automated screening failed; authority review required';
      }
      evidenceHash = await hashImage(req.file.path);
      const duplicate = await Report.findOne({ evidenceHash }).sort({ createdAt: -1 }).select('_id');
      if (duplicate) {
        duplicateOf = duplicate._id;
        screening.assessment = `Exact image duplicate of report ${String(duplicate._id).slice(-6).toUpperCase()}; authority review recommended`;
      }
    }
    const report = await Report.create({
      reporter: req.user.id, description: req.body.description, severity: req.body.severity,
      location: { type: 'Point', coordinates: [Number(req.body.longitude), Number(req.body.latitude)] },
      locationName: req.body.locationName || 'Reported location',
      mediaUrl: req.file ? `/uploads/${path.basename(req.file.path)}` : '',
      mediaType: req.file ? (req.file.mimetype.startsWith('image/') ? 'image' : 'video') : 'none',
      aiAssessment: screening.assessment, aiRelated: screening.related, evidenceHash, duplicateOf
    });
    return res.status(201).json({ report: (await serializeReports([report]))[0] });
  } catch (error) {
    if (req.file) await removeUpload(req.file.path);
    return next(error);
  }
});

app.post('/api/reports/:id/confirm', auth, [
  body('direction').isIn(['rising', 'falling', 'unchanged', 'incorrect']),
  validate
], async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ error: 'Report not found' });
    if (report.isDemo) return res.status(403).json({ error: 'Demo reports are read-only' });
    await Confirmation.create({ report: report.id, user: req.user.id, direction: req.body.direction });
    return res.json({ report: (await serializeReports([report]))[0] });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'You have already confirmed this report' });
    return next(error);
  }
});

app.patch('/api/reports/:id/review', auth, allow('authority'), async (req, res, next) => {
  try {
    if (!['Verified', 'Rejected', 'Resolved'].includes(req.body.status)) return res.status(400).json({ error: 'Choose Verified, Rejected, or Resolved' });
    const existing = await Report.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Report not found' });
    if (existing.isDemo) return res.status(403).json({ error: 'Demo reports are read-only' });
    const report = await Report.findByIdAndUpdate(req.params.id, { status: req.body.status, authorityNote: String(req.body.note || '').slice(0, 300) }, { new: true }).populate('reporter', 'name role');
    return res.json({ report: (await serializeReports([report]))[0] });
  } catch (error) { return next(error); }
});

app.get('/api/assistance', auth, async (req, res, next) => {
  try {
    const filter = req.user.role === 'authority' ? {} : req.user.role === 'responder'
      ? { $or: [{ assignee: req.user.id }, { assignee: null, status: 'Pending' }] }
      : req.user.role === 'volunteer'
      ? { $or: [{ requester: req.user.id }, { assignee: req.user.id }, { assignee: null, status: 'Pending' }] }
      : { requester: req.user.id };
    const requests = await Assistance.find(filter).populate('requester', 'name').populate('assignee', 'name role').sort({ createdAt: -1 }).limit(200);
    return res.json({ requests });
  } catch (error) { return next(error); }
});

app.post('/api/assistance', auth, [
  body('description').trim().isLength({ min: 5, max: 500 }),
  body('peopleCount').isInt({ min: 1, max: 1000 }),
  body('latitude').isFloat({ min: -90, max: 90 }),
  body('longitude').isFloat({ min: -180, max: 180 }),
  body('needs').optional().isArray({ max: 10 }),
  validate
], async (req, res, next) => {
  try {
    const request = await Assistance.create({
      requester: req.user.id, description: req.body.description, peopleCount: Number(req.body.peopleCount),
      needs: Array.isArray(req.body.needs) ? req.body.needs.filter(item => ['Medical', 'Evacuation', 'Elderly', 'Mobility support', 'Children'].includes(item)) : [],
      location: { type: 'Point', coordinates: [Number(req.body.longitude), Number(req.body.latitude)] },
      locationName: String(req.body.locationName || 'Reported location').slice(0, 120), priority: req.body.priority === 'Urgent' ? 'Urgent' : 'Standard'
    });
    return res.status(201).json({ request });
  } catch (error) { return next(error); }
});

app.patch('/api/assistance/:id', auth, allow('authority', 'responder', 'volunteer'), async (req, res, next) => {
  try {
    const status = req.body.status;
    if (!['Assigned', 'Accepted', 'Rejected', 'In Progress', 'Completed', 'Cancelled'].includes(status)) return res.status(400).json({ error: 'Invalid assistance status' });
    const existing = await Assistance.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Assistance request not found' });
    if (existing.isDemo) return res.status(403).json({ error: 'Demo requests are read-only' });
    const isAuthority = req.user.role === 'authority';
    const isAssignedVolunteer = String(existing.assignee || '') === req.user.id;
    if (!isAuthority && ['Accepted', 'Rejected'].includes(status)) {
      if (!['Pending', 'Assigned'].includes(existing.status)) return res.status(409).json({ error: 'This request is no longer available to accept' });
      if (existing.assignee && !isAssignedVolunteer) return res.status(403).json({ error: 'Only the assigned responder or volunteer can update this request' });
    } else if (!isAuthority && !isAssignedVolunteer) {
      return res.status(403).json({ error: 'Only the assigned responder or an authority can update this request' });
    }
    if (!isAuthority && status === 'In Progress' && existing.status !== 'Accepted') return res.status(409).json({ error: 'Accept the assignment before starting the response' });
    if (!isAuthority && status === 'Completed' && existing.status !== 'In Progress') return res.status(409).json({ error: 'Start the response before marking it completed' });
    if (!isAuthority && status === 'Cancelled') return res.status(403).json({ error: 'Only an authority can cancel an assistance request' });
    const update = { status };
    if (status === 'Accepted' && !isAuthority) update.assignee = req.user.id;
    if (status === 'Rejected' && !isAuthority) update.assignee = null;
    if (status === 'Assigned' && !isAuthority) return res.status(403).json({ error: 'Only an authority can assign a request' });
    if (isAuthority && req.body.assigneeId) {
      const assignee = await User.findOne({ _id: req.body.assigneeId, role: { $in: ['responder', 'volunteer'] }, accountStatus: 'Active' });
      if (!assignee) return res.status(400).json({ error: 'Assignee must be an approved responder or volunteer' });
      update.assignee = assignee.id;
    }
    const request = await Assistance.findByIdAndUpdate(req.params.id, update, { new: true }).populate('requester', 'name').populate('assignee', 'name role');
    return res.json({ request });
  } catch (error) { return next(error); }
});

app.get('/api/shelters', auth, async (_req, res, next) => {
  try { return res.json({ shelters: await Shelter.find().sort({ status: 1, name: 1 }).limit(300) }); }
  catch (error) { return next(error); }
});

app.post('/api/shelters', auth, allow('authority'), [
  body('name').trim().isLength({ min: 2, max: 120 }),
  body('address').trim().isLength({ min: 2, max: 200 }),
  body('latitude').isFloat({ min: -90, max: 90 }),
  body('longitude').isFloat({ min: -180, max: 180 }),
  body('capacity').isInt({ min: 1, max: 100000 }),
  validate
], async (req, res, next) => {
  try {
    const shelter = await Shelter.create({
      name: req.body.name, address: req.body.address,
      location: { type: 'Point', coordinates: [Number(req.body.longitude), Number(req.body.latitude)] },
      capacity: Number(req.body.capacity), contact: String(req.body.contact || '').slice(0, 40)
    });
    return res.status(201).json({ shelter });
  } catch (error) { return next(error); }
});

app.patch('/api/shelters/:id', auth, allow('authority'), async (req, res, next) => {
  try {
    const allowed = {};
    for (const key of ['name', 'address', 'contact', 'status']) if (req.body[key] !== undefined) allowed[key] = req.body[key];
    for (const key of ['capacity', 'occupancy']) if (req.body[key] !== undefined) {
      const val = Number(req.body[key]);
      if (!Number.isInteger(val) || val < 0 || val > 100000) return res.status(400).json({ error: `${key} must be a non-negative integer` });
      allowed[key] = val;
    }
    if (allowed.name !== undefined && (typeof allowed.name !== 'string' || allowed.name.trim().length < 2 || allowed.name.length > 120)) return res.status(400).json({ error: 'Shelter name must be 2–120 characters' });
    if (allowed.address !== undefined && (typeof allowed.address !== 'string' || allowed.address.trim().length < 2 || allowed.address.length > 200)) return res.status(400).json({ error: 'Shelter address must be 2–200 characters' });
    if (allowed.contact !== undefined && (typeof allowed.contact !== 'string' || allowed.contact.length > 40)) return res.status(400).json({ error: 'Contact must be 40 characters or fewer' });
    const currentShelter = await Shelter.findById(req.params.id);
    if (!currentShelter) return res.status(404).json({ error: 'Shelter not found' });
    if (currentShelter.isDemo) return res.status(403).json({ error: 'Demo shelters are read-only' });
    if ((allowed.occupancy ?? currentShelter.occupancy) > (allowed.capacity ?? currentShelter.capacity)) return res.status(400).json({ error: 'Occupancy cannot exceed shelter capacity' });
    if (allowed.status && !['Open', 'Limited', 'Full'].includes(allowed.status)) return res.status(400).json({ error: 'Invalid shelter status' });
    if (allowed.name) allowed.name = allowed.name.trim();
    if (allowed.address) allowed.address = allowed.address.trim();
    const shelter = await Shelter.findByIdAndUpdate(req.params.id, { ...allowed, updatedAt: new Date() }, { new: true, runValidators: true });
    return res.json({ shelter });
  } catch (error) { return next(error); }
});

app.get('/api/alerts', auth, async (_req, res, next) => {
  try { return res.json({ alerts: await Alert.find().populate('createdBy', 'name role').sort({ createdAt: -1 }).limit(100) }); }
  catch (error) { return next(error); }
});

app.post('/api/alerts', auth, allow('authority', 'responder'), [
  body('title').trim().isLength({ min: 2, max: 120 }),
  body('message').trim().isLength({ min: 5, max: 500 }),
  body('severity').isIn(['Low', 'Moderate', 'High', 'Severe']),
  validate
], async (req, res, next) => {
  try {
    const alert = await Alert.create({
      title: req.body.title, message: req.body.message,
      locationName: String(req.body.locationName || 'Local area').slice(0, 120),
      severity: req.body.severity, official: req.user.role === 'authority', createdBy: req.user.id
    });
    return res.status(201).json({ alert });
  } catch (error) { return next(error); }
});

app.post('/api/ganga/transcribe', auth, rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }), audioUpload.single('audio'), [
  body('language').isIn(['en', 'hi', 'kn']),
  validate
], async (req, res, next) => {
  if (!req.file) return res.status(400).json({ error: 'Record a voice message before requesting transcription' });
  try { return res.json({ transcript: await transcribeGangaAudio(req.file, req.body.language) }); }
  catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Ganga voice transcription failed:', error.message);
    return res.status(502).json({ error: 'Ganga voice transcription is unavailable right now. Try again or type your question.' });
  }
});

app.post('/api/ganga', auth, [
  body('message').isString().trim().isLength({ min: 1, max: 2000 }),
  body('history').optional().isArray({ max: 8 }),
  validate
], async (req, res, next) => {
  try { return res.json({ answer: await askGanga(req.body.message, req.body.history || []) }); }
  catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Ganga request failed:', error.message);
    return res.status(502).json({ error: 'Ganga is temporarily unavailable. Please try again.' });
  }
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const audio = err.field === 'audio';
    const error = err.code === 'LIMIT_FILE_SIZE'
      ? audio ? 'Voice recording must be 5 MB or smaller' : 'Media must be 20 MB or smaller'
      : err.code === 'LIMIT_UNEXPECTED_FILE'
        ? audio ? 'Unsupported audio format. Try recording again.' : 'Upload a JPEG, PNG, WebP, MP4, WebM, or QuickTime file'
        : 'Media upload failed';
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error });
  }
  if (err?.name === 'ValidationError') return res.status(400).json({ error: err.message });
  console.error('API error:', err.message);
  return res.status(500).json({ error: 'An unexpected server error occurred' });
});

app.use((err, _req, res, _next) => {
  // Serve React frontend
const clientDistPath = path.resolve('../client/dist');

app.use(express.static(clientDistPath));

// Handle React dashboard routes
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return next();
  }

  res.sendFile(path.join(clientDistPath, 'index.html'));
});

await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/floodguard');
startLiveDataIngestion();
startWhatsAppAgent();
app.listen(port, () => console.log(`FloodGuard API listening on http://localhost:${port}`));
