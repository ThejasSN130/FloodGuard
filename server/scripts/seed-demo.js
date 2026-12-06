import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { Alert, Assistance, Confirmation, Report, Shelter, User } from '../src/models.js';

const batchId = process.env.DEMO_SEED_BATCH_ID || 'floodguard-demo-2026-12-05';
const demoLabel = 'DEMO ONLY - NOT REAL';
const places = [
  { state: 'Assam', district: 'Kamrup Metropolitan', city: 'Guwahati', latitude: 26.1445, longitude: 91.7362 },
  { state: 'Bihar', district: 'Patna', city: 'Patna', latitude: 25.5941, longitude: 85.1376 },
  { state: 'Odisha', district: 'Cuttack', city: 'Cuttack', latitude: 20.4625, longitude: 85.8828 },
  { state: 'Karnataka', district: 'Bengaluru Urban', city: 'Bengaluru', latitude: 12.9716, longitude: 77.5946 },
  { state: 'Kerala', district: 'Ernakulam', city: 'Kochi', latitude: 9.9312, longitude: 76.2673 },
  { state: 'Uttarakhand', district: 'Dehradun', city: 'Dehradun', latitude: 30.3165, longitude: 78.0322 },
  { state: 'Maharashtra', district: 'Mumbai City', city: 'Mumbai', latitude: 19.076, longitude: 72.8777 },
  { state: 'West Bengal', district: 'Kolkata', city: 'Kolkata', latitude: 22.5726, longitude: 88.3639 },
  { state: 'Tamil Nadu', district: 'Chennai', city: 'Chennai', latitude: 13.0827, longitude: 80.2707 },
  { state: 'Andhra Pradesh', district: 'NTR', city: 'Vijayawada', latitude: 16.5062, longitude: 80.648 },
  { state: 'Telangana', district: 'Hyderabad', city: 'Hyderabad', latitude: 17.385, longitude: 78.4867 },
  { state: 'Uttar Pradesh', district: 'Varanasi', city: 'Varanasi', latitude: 25.3176, longitude: 82.9739 },
  { state: 'Punjab', district: 'Amritsar', city: 'Amritsar', latitude: 31.634, longitude: 74.8723 },
  { state: 'Himachal Pradesh', district: 'Shimla', city: 'Shimla', latitude: 31.1048, longitude: 77.1734 },
  { state: 'Manipur', district: 'Imphal West', city: 'Imphal', latitude: 24.817, longitude: 93.9368 },
  { state: 'Sikkim', district: 'Gangtok', city: 'Gangtok', latitude: 27.3314, longitude: 88.6138 },
  { state: 'Gujarat', district: 'Surat', city: 'Surat', latitude: 21.1702, longitude: 72.8311 },
  { state: 'Jharkhand', district: 'Ranchi', city: 'Ranchi', latitude: 23.3441, longitude: 85.3096 },
  { state: 'Chhattisgarh', district: 'Raipur', city: 'Raipur', latitude: 21.2514, longitude: 81.6296 },
  { state: 'Delhi', district: 'New Delhi', city: 'New Delhi', latitude: 28.6139, longitude: 77.209 }
];
const roleByIndex = ['citizen', 'authority', 'responder', 'volunteer'];
const twoDigits = value => String(value + 1).padStart(2, '0');
const point = place => ({ type: 'Point', coordinates: [place.longitude, place.latitude] });
const batchFields = { isDemo: true, seedBatchId: batchId };

if (!/^[a-zA-Z0-9_-]{1,80}$/.test(batchId)) {
  console.error('Demo seed batch ID must contain only letters, numbers, hyphens, and underscores.');
  process.exitCode = 1;
} else if (process.argv.includes('--dry-run')) {
  console.info('Dry run: would insert 20 records into each of the six demo collections; database unchanged.');
} else if (process.argv.includes('--verify')) {
  if (!process.env.MONGODB_URI) {
    console.error('Verification unavailable. MONGODB_URI is not configured for the server.');
    process.exitCode = 1;
  } else {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      const collections = [
        ['users', User],
        ['reports', Report],
        ['confirmations', Confirmation],
        ['assistance requests', Assistance],
        ['shelters', Shelter],
        ['alerts', Alert]
      ];
      const counts = await Promise.all(collections.map(([, Model]) => Model.countDocuments({ seedBatchId: batchId })));
      collections.forEach(([name], index) => console.info(`${name}: ${counts[index]}`));
      if (counts.some(count => count !== 20)) process.exitCode = 1;
    } catch {
      console.error('Could not verify the demo batch. Check the MongoDB connection and server logs.');
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
} else if (process.env.SEED_DEMO_DATA !== 'YES') {
  console.error('Database unchanged. Set SEED_DEMO_DATA=YES to explicitly authorize the demo-data insert.');
  process.exitCode = 1;
} else if (!process.env.MONGODB_URI) {
  console.error('Database unchanged. MONGODB_URI is not configured for the server.');
  process.exitCode = 1;
} else {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const now = Date.now();
    const users = await Promise.all(places.map(async (place, index) => {
      const role = roleByIndex[index % roleByIndex.length];
      const profile = {};
      if (role === 'authority') Object.assign(profile, {
        departmentName: 'Demo Disaster Management Department',
        designation: 'Demo Authority Officer',
        officialId: `${batchId}-authority-${twoDigits(index)}`,
        jurisdiction: `${place.district}, ${place.state}`
      });
      if (role === 'responder') Object.assign(profile, {
        organizationName: 'Demo Flood Response Team',
        designation: 'Demo Responder',
        responderId: `${batchId}-responder-${twoDigits(index)}`,
        emergencyContact: '0000000000',
        operatingState: place.state,
        operatingDistrict: place.district,
        rescueServices: ['Water rescue', 'Evacuation support'],
        teamSize: 4
      });
      if (role === 'volunteer') Object.assign(profile, {
        emergencyContact: '0000000000',
        operatingState: place.state,
        operatingDistrict: place.district,
        areasWillingToCover: [place.district],
        areasOfInterest: ['Flood information gathering', 'Water-level updates']
      });
      return {
        _id: new mongoose.Types.ObjectId(),
        ...batchFields,
        name: `DEMO SAMPLE ${role.toUpperCase()} ${twoDigits(index)}`,
        email: `demo.${batchId}.${role}.${twoDigits(index)}@example.invalid`,
        password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
        role,
        address: { state: place.state, district: place.district, city: place.city, area: 'Sample area only', pincode: '000000' },
        currentLocation: point(place),
        profile,
        accountStatus: 'Suspended',
        verificationStatus: 'Pending',
        notificationsEnabled: false,
        smsNotificationsEnabled: false,
        whatsappConsent: false,
        whatsappNotificationsEnabled: false,
        createdAt: new Date(now - (index + 1) * 86_400_000)
      };
    }));

    const reports = places.map((place, index) => ({
      _id: new mongoose.Types.ObjectId(),
      ...batchFields,
      reporter: users[index]._id,
      description: `${demoLabel}. Fictional sample observation; not a current flood report. Sample ${twoDigits(index)}.`,
      severity: 'Low',
      location: point(place),
      locationName: `${demoLabel} - ${place.city}, ${place.state}`,
      mediaUrl: '',
      mediaType: 'none',
      createdAt: new Date(now - (index + 1) * 86_400_000),
      status: 'Pending',
      aiAssessment: 'Demo record; no image assessment was performed.',
      aiRelated: null,
      credibility: 20
    }));
    const confirmations = places.map((_, index) => ({
      ...batchFields,
      report: reports[index]._id,
      user: users[(index + 1) % users.length]._id,
      direction: ['rising', 'falling', 'unchanged', 'incorrect'][index % 4],
      createdAt: new Date(now - index * 3_600_000)
    }));
    const assistance = places.map((place, index) => ({
      ...batchFields,
      requester: users[index]._id,
      description: `${demoLabel}. Fictional test request; no real person needs assistance. Sample ${twoDigits(index)}.`,
      peopleCount: index % 4 + 1,
      needs: ['Evacuation'],
      location: point(place),
      locationName: `${demoLabel} - ${place.city}, ${place.state}`,
      priority: 'Standard',
      status: 'Pending',
      assignee: null,
      createdAt: new Date(now - index * 3_600_000)
    }));
    const shelters = places.map((place, index) => {
      const capacity = 40 + index * 5;
      const occupancy = index % 3 === 0 ? capacity : index % 3 === 1 ? Math.floor(capacity / 2) : 0;
      return {
        ...batchFields,
        name: `${demoLabel} - Sample Relief Centre ${twoDigits(index)}`,
        address: `Sample address only, ${place.city}, ${place.state}`,
        location: point(place),
        capacity,
        occupancy,
        contact: '',
        status: occupancy === capacity ? 'Full' : occupancy ? 'Limited' : 'Open',
        updatedAt: new Date(now - index * 3_600_000)
      };
    });
    const alerts = places.map((place, index) => ({
      ...batchFields,
      title: `${demoLabel} - Sample advisory ${twoDigits(index)}`,
      message: 'Synthetic test record only. This is not a real warning, emergency instruction, or official notice.',
      locationName: `${demoLabel} - ${place.city}, ${place.state}`,
      severity: 'Low',
      official: false,
      createdBy: users[(index + 3) % users.length]._id,
      createdAt: new Date(now - index * 3_600_000)
    }));

    const batches = [
      [User, users],
      [Report, reports],
      [Confirmation, confirmations],
      [Assistance, assistance],
      [Shelter, shelters],
      [Alert, alerts]
    ];
    for (const [Model, documents] of batches) {
      const failures = documents.map(document => new Model(document).validateSync()).filter(Boolean);
      if (failures.length) throw new Error(`DEMO_RECORD_VALIDATION_FAILED:${Model.modelName}:${Object.keys(failures[0].errors).join(',')}`);
    }

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const existing = await Promise.all(batches.map(([Model]) => Model.countDocuments({ seedBatchId: batchId }).session(session)));
        if (existing.some(count => count > 0)) throw new Error('DEMO_BATCH_ALREADY_EXISTS');
        for (const [Model, documents] of batches) await Model.insertMany(documents, { session });
        const inserted = await Promise.all(batches.map(([Model]) => Model.countDocuments({ seedBatchId: batchId }).session(session)));
        if (inserted.some(count => count !== 20)) throw new Error('DEMO_BATCH_COUNT_MISMATCH');
      });
    } finally {
      await session.endSession();
    }
    console.info('Inserted 20 demo records into each: users, reports, confirmations, assistance requests, shelters, and alerts.');
    console.info('All inserted rows are marked as demo data; sample users are suspended and have no usable passwords.');
  } catch (error) {
    if (error.message === 'DEMO_BATCH_ALREADY_EXISTS') {
      console.error(`Database unchanged: demo batch "${batchId}" already exists.`);
    } else if (error.message.startsWith('DEMO_RECORD_VALIDATION_FAILED:')) {
      const [, modelName, fields] = error.message.split(':');
      console.error(`Database unchanged: generated ${modelName} records failed schema validation on: ${fields}.`);
    } else {
      console.error('Demo data insert failed. The transaction was not committed; check the MongoDB connection and server logs.');
      console.error(`Failure type: ${error.name || 'unknown'}${Number.isInteger(error.code) ? ` (${error.code})` : ''}`);
    }
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
