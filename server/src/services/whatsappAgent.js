import cron from 'node-cron';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { buffer } from '@turf/turf';
import { FloodZone, User, WhatsAppAlertLog } from '../models.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NEARBY_ALERT_KM = 10;
let scanInProgress = false;

function digitsOnly(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function formatMetric(value, suffix) {
  return Number.isFinite(value) ? `${value} ${suffix}` : 'not available';
}

function routePlannerUrl() {
  return process.env.FLOODGUARD_ROUTER_URL || 'http://localhost:5173/#/dashboard';
}

function getWhatsAppConfig() {
  const { META_WHATSAPP_ACCESS_TOKEN, META_WHATSAPP_PHONE_NUMBER_ID } = process.env;
  if (!META_WHATSAPP_ACCESS_TOKEN || !META_WHATSAPP_PHONE_NUMBER_ID) return null;
  return {
    token: META_WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: META_WHATSAPP_PHONE_NUMBER_ID,
    apiVersion: process.env.META_WHATSAPP_API_VERSION || 'v22.0'
  };
}

async function postWhatsAppMessage(phone, message) {
  const config = getWhatsAppConfig();
  if (!config) {
    console.info(`WhatsApp test mode: message for recipient ending ${digitsOnly(phone).slice(-4)} was recorded but not sent.`);
    return { status: 'simulated', providerMessageId: '' };
  }
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: digitsOnly(phone),
      ...message
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Meta WhatsApp Cloud API returned status ${response.status}`);
  const result = await response.json();
  const providerMessageId = result.messages?.[0]?.id;
  if (!providerMessageId) throw new Error('Meta WhatsApp Cloud API did not return a message ID');
  return { status: 'sent', providerMessageId };
}

async function generateText(prompt, fallback) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fallback;
  try {
    const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    });
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    return text ? text.slice(0, 500) : fallback;
  } catch (error) {
    console.error('WhatsApp Gemini generation failed; using factual fallback:', error.message);
    return fallback;
  }
}

async function claimAlert(eventKey, fields, eventType = 'forecast-alert') {
  const reclaimableStatuses = [
    { status: 'failed' },
    { status: 'processing', updatedAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) } }
  ];
  if (getWhatsAppConfig()) reclaimableStatuses.push({ status: 'simulated' });
  try {
    return await WhatsAppAlertLog.findOneAndUpdate(
      {
        eventKey,
        $or: reclaimableStatuses
      },
      {
        $set: { status: 'processing', failureReason: '', updatedAt: new Date() },
        $setOnInsert: { ...fields, eventKey, eventType, createdAt: new Date() }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code === 11000) return null;
    throw error;
  }
}

export async function sendWelcomeWhatsApp(user) {
  if (!user?.phone || user.whatsappConsent !== true || user.whatsappNotificationsEnabled !== true) {
    return { status: 'skipped', reason: 'WhatsApp consent is not enabled' };
  }

  const eventKey = `welcome:${user.id}`;
  const log = await claimAlert(eventKey, { user: user._id }, 'welcome');
  if (!log) return { status: 'skipped', reason: 'Welcome message was already sent or is in progress' };

  try {
    const templateName = process.env.META_WHATSAPP_WELCOME_TEMPLATE;
    if (getWhatsAppConfig() && !templateName) {
      throw new Error('Configure META_WHATSAPP_WELCOME_TEMPLATE with an approved welcome template before sending');
    }

    const welcomeText = `Hi ${String(user.name || 'there').slice(0, 80)}, welcome to FloodGuard! We are glad you are here. Sign in to view local flood updates and community support.`;
    const result = templateName
      ? await postWhatsAppMessage(user.phone, {
        type: 'template',
        template: {
          name: templateName,
          language: { code: process.env.META_WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
          components: [{
            type: 'body',
            parameters: [{ type: 'text', text: String(user.name || 'there').slice(0, 80) }]
          }]
        }
      })
      : await postWhatsAppMessage(user.phone, {
        type: 'text',
        text: { body: welcomeText }
      });

    await WhatsAppAlertLog.updateOne({ _id: log._id }, {
      $set: {
        status: result.status,
        providerMessageId: result.providerMessageId,
        sentAt: result.status === 'sent' ? new Date() : null,
        updatedAt: new Date()
      }
    });
    return { status: result.status };
  } catch (error) {
    await WhatsAppAlertLog.updateOne({ _id: log._id }, {
      $set: { status: 'failed', failureReason: error.message.slice(0, 300), updatedAt: new Date() }
    });
    throw error;
  }
}

function nearbyUsersQuery(zone) {
  const buffered = buffer({ type: 'Feature', properties: {}, geometry: zone.geometry }, NEARBY_ALERT_KM, { units: 'kilometers' });
  if (!buffered?.geometry) throw new Error(`Could not create an alert search boundary for flood zone "${zone.regionName}"`);
  const geometry = buffered.geometry;
  return {
    role: { $in: ['citizen', 'user'] },
    whatsappConsent: true,
    whatsappNotificationsEnabled: true,
    phone: { $exists: true, $ne: '' },
    'alertPreferences.floodAlerts': { $ne: false },
    $or: [
      { 'registeredLocation.location': { $geoWithin: { $geometry: geometry } } },
      { currentLocation: { $geoWithin: { $geometry: geometry } } }
    ]
  };
}

async function createForecastAlert(user, zone) {
  const predictionDate = new Date(zone.predictedFloodDate);
  const predictionDay = predictionDate.toISOString().slice(0, 10);
  const eventKey = `forecast:${zone.id}:${predictionDay}:${user.id}`;
  const log = await claimAlert(eventKey, {
    user: user._id,
    floodZone: zone._id,
    predictedFloodDate: predictionDate
  });
  if (!log) return;

  try {
    const forecastDate = predictionDate.toLocaleDateString(user.language || 'en', {
      dateStyle: 'medium',
      timeZone: 'UTC'
    });
    const rainfall = formatMetric(zone.rainfallMm, 'mm');
    const discharge = formatMetric(zone.riverDischargeM3s, 'm³/s');
    const waterLevel = formatMetric(zone.waterLevelMeters, 'm');
    const facts = `Area: ${zone.regionName}. Severity: ${zone.severity}. Predicted window: ${forecastDate}. River discharge: ${discharge}. Water level: ${waterLevel}. Forecast rainfall: ${rainfall}.`;
    const fallback = 'Follow official local advisories, avoid floodwater, and use the route planner before travelling.';
    const guidance = await generateText(
      `Write one short, calm, actionable flood-preparedness sentence in ${user.language || 'English'}. Use only these verified facts: ${facts}. Do not invent safety conditions, evacuation orders, or contact details. Point to the official route planner. Keep it under 35 words.`,
      fallback
    );
    const routeUrl = routePlannerUrl();
    const body = [
      { type: 'text', text: String(user.name || 'resident').slice(0, 80) },
      { type: 'text', text: String(zone.regionName).slice(0, 120) },
      { type: 'text', text: forecastDate },
      { type: 'text', text: `${discharge}; water level ${waterLevel}` },
      { type: 'text', text: rainfall },
      { type: 'text', text: guidance },
      { type: 'text', text: routeUrl }
    ];
    const templateName = process.env.META_WHATSAPP_ALERT_TEMPLATE;
    if (getWhatsAppConfig() && !templateName) {
      throw new Error('Configure META_WHATSAPP_ALERT_TEMPLATE with an approved Meta message template before sending scheduled alerts');
    }
    const languageCode = process.env.META_WHATSAPP_TEMPLATE_LANGUAGE || 'en';
    const result = templateName
      ? await postWhatsAppMessage(user.phone, {
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode },
          components: [{ type: 'body', parameters: body }]
        }
      })
      : await postWhatsAppMessage(user.phone, {
        type: 'text',
        text: { body: `FloodGuard advance forecast — ${facts} ${guidance} ${routeUrl}` }
      });
    await WhatsAppAlertLog.updateOne({ _id: log._id }, {
      $set: {
        status: result.status,
        providerMessageId: result.providerMessageId,
        sentAt: result.status === 'sent' ? new Date() : null,
        updatedAt: new Date()
      }
    });
  } catch (error) {
    await WhatsAppAlertLog.updateOne({ _id: log._id }, {
      $set: { status: 'failed', failureReason: error.message.slice(0, 300), updatedAt: new Date() }
    });
    console.error(`WhatsApp alert delivery failed for event ${eventKey}:`, error.message);
  }
}

export async function runTenDayAlertScan() {
  if (scanInProgress) return { skipped: true };
  scanInProgress = true;
  try {
    const now = new Date();
    const zones = await FloodZone.find({
      isActive: true,
      isDemo: { $ne: true },
      severity: { $in: ['watch', 'critical'] },
      predictedFloodDate: { $gt: now, $lte: new Date(now.getTime() + 10 * DAY_MS) }
    }).limit(500);
    let matchedUsers = 0;
    for (const zone of zones) {
      const users = await User.find(nearbyUsersQuery(zone)).limit(2000);
      matchedUsers += users.length;
      for (const user of users) await createForecastAlert(user, zone);
    }
    return { zones: zones.length, matchedUsers };
  } finally {
    scanInProgress = false;
  }
}

async function getNearbyZones(user) {
  const location = user.registeredLocation?.location || user.currentLocation;
  if (location?.coordinates?.length === 2) {
    return FloodZone.aggregate([
      {
        $geoNear: {
          near: location,
          distanceField: 'distanceMeters',
          maxDistance: 100000,
          spherical: true,
          key: 'geometry',
          query: { isActive: true, isDemo: { $ne: true }, severity: { $in: ['watch', 'critical'] } }
        }
      },
      { $limit: 10 }
    ]);
  }
  const region = user.address?.district || user.address?.state;
  if (!region) return [];
  return FloodZone.find({
    isActive: true,
    isDemo: { $ne: true },
    severity: { $in: ['watch', 'critical'] },
    $or: [{ district: new RegExp(`^${region.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }, { state: new RegExp(`^${region.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }]
  }).limit(10).lean();
}

function formatZoneFacts(zones) {
  if (!zones.length) return 'No matching active watch or critical flood-zone record was found in the FloodGuard database. This is not confirmation that the area is safe.';
  return zones.map(zone => [
    `${zone.regionName} (${zone.severity})`,
    zone.predictedFloodDate ? `forecast date ${new Date(zone.predictedFloodDate).toISOString().slice(0, 10)}` : '',
    Number.isFinite(zone.waterLevelMeters) ? `water level ${zone.waterLevelMeters} m` : '',
    Number.isFinite(zone.rainfallMm) ? `rainfall ${zone.rainfallMm} mm` : ''
  ].filter(Boolean).join(', ')).join('; ');
}

export async function handleWhatsAppReply({ phone, text, messageId }) {
  const normalizedText = String(text || '').trim().toUpperCase();
  if (!['STATUS', 'SAFE ROUTE'].includes(normalizedText) || !messageId) return { ignored: true };
  const phoneDigits = digitsOnly(phone);
  if (phoneDigits.length < 8 || phoneDigits.length > 15) return { ignored: true };
  const user = await User.findOne({ phone: { $in: [phoneDigits, `+${phoneDigits}`] } });
  if (!user) return { ignored: true };

  const eventKey = `reply:${messageId}`;
  let log;
  try {
    log = await WhatsAppAlertLog.create({
      eventKey,
      eventType: 'reply',
      user: user._id,
      status: 'processing'
    });
  } catch (error) {
    if (error.code === 11000) return { duplicate: true };
    throw error;
  }

  try {
    const zones = await getNearbyZones(user);
    const facts = formatZoneFacts(zones);
    const fallback = normalizedText === 'SAFE ROUTE'
      ? `Open the FloodGuard route planner: ${routePlannerUrl()}. It checks mapped flood zones only; follow local emergency-authority instructions and never enter floodwater. ${facts}`
      : `${facts} Data can be incomplete or delayed. Follow official local advisories; call 112 in India for immediate danger.`;
    const prompt = normalizedText === 'SAFE ROUTE'
      ? `Respond briefly to a user requesting a safe route. These are the only FloodGuard database facts: ${facts}. No route has been calculated in this chat. Direct the user to this planner: ${routePlannerUrl()}. Never claim the route is safe or give an evacuation order.`
      : `Answer "STATUS" using only these FloodGuard database facts: ${facts}. State clearly if no matching records were found. Do not infer safety or claim this is a complete live feed. Include a short instruction to follow local authorities.`;
    const reply = await generateText(prompt, fallback);
    const result = await postWhatsAppMessage(user.phone, { type: 'text', text: { body: reply } });
    await WhatsAppAlertLog.updateOne({ _id: log._id }, {
      $set: {
        status: result.status,
        providerMessageId: result.providerMessageId,
        sentAt: result.status === 'sent' ? new Date() : null,
        updatedAt: new Date()
      }
    });
    return { status: result.status };
  } catch (error) {
    await WhatsAppAlertLog.updateOne({ _id: log._id }, {
      $set: { status: 'failed', failureReason: error.message.slice(0, 300), updatedAt: new Date() }
    });
    throw error;
  }
}

export function startWhatsAppAgent() {
  void runTenDayAlertScan().catch(error => console.error('Initial 10-day WhatsApp alert scan failed:', error.message));
  return cron.schedule('0 * * * *', () => {
    void runTenDayAlertScan().catch(error => console.error('Scheduled 10-day WhatsApp alert scan failed:', error.message));
  });
}
