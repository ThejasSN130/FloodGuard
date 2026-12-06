import mongoose from 'mongoose';

const pointSchema = new mongoose.Schema({
  type: { type: String, enum: ['Point'], default: 'Point' },
  coordinates: { type: [Number], default: undefined }
}, { _id: false });

const addressSchema = new mongoose.Schema({
  state: { type: String, trim: true, maxlength: 80, default: '' },
  district: { type: String, trim: true, maxlength: 80, default: '' },
  city: { type: String, trim: true, maxlength: 80, default: '' },
  area: { type: String, trim: true, maxlength: 120, default: '' },
  pincode: { type: String, trim: true, maxlength: 6, default: '' }
}, { _id: false });

const roleProfileSchema = new mongoose.Schema({
  departmentName: { type: String, trim: true, maxlength: 120, default: '' },
  designation: { type: String, trim: true, maxlength: 100, default: '' },
  officialId: { type: String, trim: true, maxlength: 80, default: '' },
  jurisdiction: { type: String, trim: true, maxlength: 160, default: '' },
  organizationName: { type: String, trim: true, maxlength: 120, default: '' },
  responderId: { type: String, trim: true, maxlength: 80, default: '' },
  trainingDetails: { type: String, trim: true, maxlength: 1000, default: '' },
  emergencyContact: { type: String, trim: true, maxlength: 16, default: '' },
  operatingState: { type: String, trim: true, maxlength: 80, default: '' },
  operatingDistrict: { type: String, trim: true, maxlength: 80, default: '' },
  baseLocation: { type: pointSchema, default: undefined },
  rescueServices: { type: [String], enum: ['Water rescue', 'Medical first aid', 'Evacuation support', 'Search and rescue', 'Transportation assistance', 'Relief material distribution'], default: [] },
  teamSize: { type: Number, min: 1, max: 1000, default: 1 },
  availability: { type: String, enum: ['Available', 'Busy', 'Unavailable'], default: 'Available' },
  areasWillingToCover: { type: [String], default: [] },
  volunteerExperience: { type: String, trim: true, maxlength: 1000, default: '' },
  areasOfInterest: { type: [String], enum: ['Flood information gathering', 'Water-level updates', 'Blocked-road reporting', 'Damaged infrastructure reporting', 'Identifying affected households', 'Shelter availability updates', 'Food and water distribution coordination', 'Identifying people requiring assistance'], default: [] },
  departmentDocumentPath: { type: String, default: '' },
  certificateDocumentPath: { type: String, default: '' }
}, { _id: false });

const savedLocationSchema = new mongoose.Schema({
  label: { type: String, trim: true, maxlength: 80, required: true },
  address: { type: addressSchema, default: () => ({}) },
  location: { type: pointSchema, required: true }
}, { _id: true });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['citizen', 'authority', 'responder', 'volunteer'], default: 'citizen' },
  phone: { type: String, trim: true, default: undefined, index: { unique: true, sparse: true } },
  phoneVerifiedAt: { type: Date, default: null },
  address: { type: addressSchema, default: () => ({}) },
  currentLocation: { type: pointSchema, default: undefined },
  registeredLocation: {
    name: { type: String, trim: true, maxlength: 160, default: '' },
    coordinates: { type: [Number], default: undefined },
    location: { type: pointSchema, default: undefined }
  },
  profile: { type: roleProfileSchema, default: () => ({}) },
  profilePictureUrl: { type: String, default: '' },
  savedLocations: { type: [savedLocationSchema], default: [] },
  language: { type: String, enum: ['en', 'hi', 'kn'], default: 'en' },
  notificationsEnabled: { type: Boolean, default: true },
  smsNotificationsEnabled: { type: Boolean, default: true },
  whatsappConsent: { type: Boolean, default: false },
  whatsappNotificationsEnabled: { type: Boolean, default: false },
  alertPreferences: {
    floodAlerts: { type: Boolean, default: true },
    forecastAlerts: { type: Boolean, default: true }
  },
  accountStatus: { type: String, enum: ['Pending', 'Active', 'Rejected', 'Suspended'], default: 'Active' },
  verificationStatus: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Verified' },
  isDemo: { type: Boolean, default: false },
  seedBatchId: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});
userSchema.index({ currentLocation: '2dsphere' });
userSchema.index({ 'registeredLocation.location': '2dsphere' });

const phoneVerificationSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  lastSentAt: { type: Date, required: true },
  verifiedAt: { type: Date, default: null },
  consumedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true }
});
phoneVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const reportSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  severity: { type: String, enum: ['Low', 'Moderate', 'High', 'Severe'], required: true },
  location: { type: pointSchema, required: true },
  locationName: { type: String, trim: true, maxlength: 120, default: 'Reported location' },
  mediaUrl: { type: String, default: '' },
  mediaType: { type: String, enum: ['image', 'video', 'none'], default: 'none' },
  createdAt: { type: Date, default: Date.now },
  status: { type: String, enum: ['Pending', 'Verified', 'Rejected', 'Resolved'], default: 'Pending' },
  aiAssessment: { type: String, default: 'AI screening not run' },
  aiRelated: { type: Boolean, default: null },
  evidenceHash: { type: String, default: '' },
  duplicateOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Report', default: null },
  authorityNote: { type: String, default: '' },
  credibility: { type: Number, min: 0, max: 100, default: 40 },
  isDemo: { type: Boolean, default: false },
  seedBatchId: { type: String, default: '' }
});
reportSchema.index({ location: '2dsphere' });
reportSchema.index({ createdAt: -1 });

const confirmationSchema = new mongoose.Schema({
  report: { type: mongoose.Schema.Types.ObjectId, ref: 'Report', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  direction: { type: String, enum: ['rising', 'falling', 'unchanged', 'incorrect'], required: true },
  isDemo: { type: Boolean, default: false },
  seedBatchId: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});
confirmationSchema.index({ report: 1, user: 1 }, { unique: true });

const assistanceSchema = new mongoose.Schema({
  requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  peopleCount: { type: Number, min: 1, max: 1000, required: true },
  needs: { type: [String], default: [] },
  location: { type: pointSchema, required: true },
  locationName: { type: String, trim: true, maxlength: 120, default: 'Reported location' },
  priority: { type: String, enum: ['Standard', 'Urgent'], default: 'Standard' },
  status: { type: String, enum: ['Pending', 'Assigned', 'Accepted', 'Rejected', 'In Progress', 'Completed', 'Cancelled'], default: 'Pending' },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  isDemo: { type: Boolean, default: false },
  seedBatchId: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});
assistanceSchema.index({ location: '2dsphere' });

const shelterSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  address: { type: String, required: true, trim: true, maxlength: 200 },
  location: { type: pointSchema, required: true },
  capacity: { type: Number, min: 0, required: true },
  occupancy: { type: Number, min: 0, default: 0 },
  contact: { type: String, trim: true, maxlength: 40, default: '' },
  status: { type: String, enum: ['Open', 'Limited', 'Full'], default: 'Open' },
  isDemo: { type: Boolean, default: false },
  seedBatchId: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now }
});
shelterSchema.index({ location: '2dsphere' });

const alertSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 500 },
  locationName: { type: String, trim: true, maxlength: 120, default: 'Local area' },
  severity: { type: String, enum: ['Low', 'Moderate', 'High', 'Severe'], required: true },
  official: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  isDemo: { type: Boolean, default: false },
  seedBatchId: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now }
});

const floodZoneSchema = new mongoose.Schema({
  regionName: { type: String, required: true, trim: true, maxlength: 120 },
  district: { type: String, trim: true, maxlength: 80, default: '' },
  state: { type: String, trim: true, maxlength: 80, default: '' },
  severity: { type: String, enum: ['safe', 'watch', 'critical'], required: true },
  waterLevelMeters: { type: Number, min: 0, default: undefined },
  riverDischargeM3s: { type: Number, min: 0, default: undefined },
  rainfallMm: { type: Number, min: 0, default: undefined },
  predictedFloodDate: { type: Date, default: null },
  geometry: {
    type: { type: String, enum: ['Polygon'], required: true },
    coordinates: { type: [[[Number]]], required: true }
  },
  sourceApi: { type: String, trim: true, maxlength: 160, default: 'authority' },
  isDemo: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  updatedAt: { type: Date, default: Date.now }
});
floodZoneSchema.index({ geometry: '2dsphere' });
floodZoneSchema.index({ severity: 1, predictedFloodDate: 1, isActive: 1 });

const weatherTelemetrySchema = new mongoose.Schema({
  locationId: { type: String, required: true, trim: true, maxlength: 120 },
  locationName: { type: String, required: true, trim: true, maxlength: 160 },
  location: { type: pointSchema, required: true },
  forecastDate: { type: Date, required: true },
  rainfallMm: { type: Number, min: 0, default: undefined },
  riverDischargeM3s: { type: Number, min: 0, default: undefined },
  riverDischargeMeanM3s: { type: Number, min: 0, default: undefined },
  source: { type: String, enum: ['open-meteo'], default: 'open-meteo' },
  updatedAt: { type: Date, default: Date.now }
});
weatherTelemetrySchema.index({ locationId: 1, forecastDate: 1, source: 1 }, { unique: true });
weatherTelemetrySchema.index({ location: '2dsphere' });

const evacuationRouteSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  origin: { type: pointSchema, required: true },
  destination: { type: pointSchema, required: true },
  status: { type: String, enum: ['safe-route-found', 'all-routes-blocked', 'no-route'], required: true },
  candidates: [{
    geometry: { type: mongoose.Schema.Types.Mixed, required: true },
    distanceMeters: { type: Number, min: 0, required: true },
    durationSeconds: { type: Number, min: 0, required: true },
    blocked: { type: Boolean, required: true },
    blockedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FloodZone' }]
  }],
  createdAt: { type: Date, default: Date.now }
});
evacuationRouteSchema.index({ createdAt: -1 });

const incidentReportSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  location: { type: pointSchema, required: true },
  locationName: { type: String, trim: true, maxlength: 160, default: '' },
  peopleCount: { type: Number, min: 1, max: 1000, default: 1 },
  status: { type: String, enum: ['open', 'en_route', 'on_scene', 'resolved', 'cancelled'], default: 'open' },
  assignedResponder: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
incidentReportSchema.index({ location: '2dsphere' });
incidentReportSchema.index({ status: 1, createdAt: -1 });

const whatsappAlertLogSchema = new mongoose.Schema({
  eventKey: { type: String, required: true, unique: true, maxlength: 200 },
  eventType: { type: String, enum: ['forecast-alert', 'reply', 'welcome'], required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  floodZone: { type: mongoose.Schema.Types.ObjectId, ref: 'FloodZone', default: null },
  predictedFloodDate: { type: Date, default: null },
  providerMessageId: { type: String, default: '' },
  status: { type: String, enum: ['processing', 'sent', 'simulated', 'failed'], required: true },
  failureReason: { type: String, maxlength: 300, default: '' },
  sentAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
whatsappAlertLogSchema.index({ user: 1, floodZone: 1, predictedFloodDate: 1 });

export const User = mongoose.model('User', userSchema);
export const PhoneVerification = mongoose.model('PhoneVerification', phoneVerificationSchema);
export const Report = mongoose.model('Report', reportSchema);
export const Confirmation = mongoose.model('Confirmation', confirmationSchema);
export const Assistance = mongoose.model('Assistance', assistanceSchema);
export const Shelter = mongoose.model('Shelter', shelterSchema);
export const Alert = mongoose.model('Alert', alertSchema);
export const FloodZone = mongoose.model('FloodZone', floodZoneSchema);
export const WeatherTelemetry = mongoose.model('WeatherTelemetry', weatherTelemetrySchema);
export const EvacuationRoute = mongoose.model('EvacuationRoute', evacuationRouteSchema);
export const IncidentReport = mongoose.model('IncidentReport', incidentReportSchema);
export const WhatsAppAlertLog = mongoose.model('WhatsAppAlertLog', whatsappAlertLogSchema);
