import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

export function scoreReport(report, confirmationCount = 0) {
  const ageHours = Math.max(0, (Date.now() - new Date(report.createdAt).getTime()) / 3_600_000);
  const freshness = Math.max(0, 30 - Math.floor(ageHours / 2));
  const community = Math.min(25, confirmationCount * 5);
  const evidence = report.mediaUrl ? 15 : 0;
  const review = report.status === 'Verified' ? 25 : report.status === 'Rejected' ? -35 : 0;
  const ai = report.aiRelated === true ? 10 : report.aiRelated === false ? -15 : 0;
  const duplicate = report.duplicateOf ? -20 : 0;
  return Math.max(0, Math.min(100, 25 + freshness + community + evidence + review + ai + duplicate));
}

export async function screenImage(filePath, mimeType, description) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { related: null, assessment: 'AI screening unavailable: configure GEMINI_API_KEY' };
  const bytes = await fs.readFile(filePath);
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: `Assess whether this image provides visual evidence of flooding. Reply with JSON only: {"floodRelated":true or false,"reason":"brief explanation"}. Treat the reporter description as unverified context: ${description}` },
          { inlineData: { mimeType, data: bytes.toString('base64') } }
        ]
      }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 }
    })
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Image screening service returned ${response.status}: ${detail}`);
  }
  const result = await response.json();
  const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Image screening service returned no assessment');
  const parsed = JSON.parse(text);
  return {
    related: typeof parsed.floodRelated === 'boolean' ? parsed.floodRelated : null,
    assessment: String(parsed.reason || 'Visual review required').slice(0, 300)
  };
}

export async function askGanga(message, context = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = new Error('Ganga is not configured. Add GEMINI_API_KEY to the server environment.');
    error.status = 503;
    throw error;
  }
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const contents = context.slice(-8).filter(item => ['user', 'model'].includes(item.role) && typeof item.text === 'string').map(item => ({
    role: item.role,
    parts: [{ text: item.text.slice(0, 2000) }]
  }));
  contents.push({ role: 'user', parts: [{ text: message.slice(0, 2000) }] });
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: 'You are Ganga, FloodGuard’s calm emergency information assistant. Assume the user is in India unless they say otherwise; default location-dependent answers to India and prioritize Indian public services, terminology, and official sources. If advice depends on a specific state, city, or district, ask for that location rather than guessing. Give concise, practical, non-alarmist guidance. Never claim access to live conditions or official dispatch. Encourage users to follow local emergency authorities, avoid floodwater, and call India’s emergency number 112 for immediate danger. Reply in the language the user uses, including Hindi and Kannada when appropriate.' }] },
      contents
    })
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Ganga service returned ${response.status}: ${detail}`);
  }
  const result = await response.json();
  const text = result.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
  if (!text) throw new Error('Ganga service returned no response');
  return text;
}

export async function transcribeGangaAudio(file, language) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = new Error('Ganga voice transcription is not configured. Add GEMINI_API_KEY to the server environment.');
    error.status = 503;
    throw error;
  }
  const languageNames = { en: 'English', hi: 'Hindi', kn: 'Kannada' };
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: `Transcribe this short spoken question in ${languageNames[language]} exactly. Return only the transcript, preserve the original script, and do not answer the question.` },
          { inlineData: { mimeType: file.mimetype.split(';')[0], data: file.buffer.toString('base64') } }
        ]
      }],
      generationConfig: { temperature: 0 }
    })
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Voice transcription service returned ${response.status}: ${detail}`);
  }
  const result = await response.json();
  const transcript = result.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
  if (!transcript) throw new Error('Voice transcription service returned no transcript');
  return transcript.slice(0, 2000);
}

function getMsg91Config() {
  const authKey = process.env.MSG91_AUTH_KEY;
  const templateId = process.env.MSG91_OTP_TEMPLATE_ID;
  if (!authKey || !templateId) {
    const error = new Error('Phone verification is not configured. Set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID on the server.');
    error.status = 503;
    throw error;
  }
  return { authKey, templateId };
}

export async function sendPhoneOtp(phone) {
  const { authKey, templateId } = getMsg91Config();
  const response = await fetch('https://control.msg91.com/api/v5/otp', {
    method: 'POST',
    headers: { authkey: authKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ template_id: templateId, mobile: phone, otp_length: 6, otp_expiry: 5 })
  });
  if (!response.ok) throw new Error(`MSG91 OTP send failed with status ${response.status}`);
  const result = await response.json();
  if (result.type && result.type !== 'success') throw new Error('MSG91 did not accept the OTP request');
  return true;
}

export async function verifyPhoneOtp(phone, otp) {
  const { authKey } = getMsg91Config();
  const url = new URL('https://control.msg91.com/api/v5/otp/verify');
  url.searchParams.set('mobile', phone);
  url.searchParams.set('otp', otp);
  const response = await fetch(url, { headers: { authkey: authKey } });
  if (!response.ok) throw new Error(`MSG91 OTP verification failed with status ${response.status}`);
  const result = await response.json();
  return result.type === 'success';
}

export function removeUpload(filePath) {
  if (filePath) return fs.unlink(path.resolve(filePath)).catch(error => {
    console.warn('Could not remove temporary upload:', error.message);
  });
}

export async function hashImage(filePath) {
  const content = await fs.readFile(filePath);
  return createHash('sha256').update(content).digest('hex');
}
