import 'dotenv/config';
import mongoose from 'mongoose';
import { FloodZone } from '../src/models.js';

const sampleZones = [
  {
    regionName: 'SIMULATION ONLY - Varanasi low-lying corridor',
    district: 'Varanasi',
    state: 'Uttar Pradesh',
    severity: 'critical',
    waterLevelMeters: 3.2,
    riverDischargeM3s: 1180,
    rainfallMm: 42,
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [83.005, 25.296],
        [83.035, 25.296],
        [83.041, 25.311],
        [83.031, 25.326],
        [83.009, 25.322],
        [83.005, 25.296]
      ]]
    }
  },
  {
    regionName: 'SIMULATION ONLY - Guwahati riverfront test sector',
    district: 'Kamrup Metropolitan',
    state: 'Assam',
    severity: 'watch',
    waterLevelMeters: 2.4,
    riverDischargeM3s: 960,
    rainfallMm: 28,
    geometry: {
      type: 'Polygon',
      coordinates: [[
        [91.695, 26.145],
        [91.728, 26.143],
        [91.741, 26.158],
        [91.727, 26.176],
        [91.700, 26.171],
        [91.695, 26.145]
      ]]
    }
  }
];

if (process.argv.includes('--dry-run')) {
  console.info(`Dry run: ${sampleZones.length} simulation-only polygons; database unchanged.`);
} else if (process.env.SEED_DEMO_DATA !== 'YES') {
  console.error('Database unchanged. Set SEED_DEMO_DATA=YES to authorize inserting simulation-only flood zones.');
  process.exitCode = 1;
} else if (!process.env.MONGODB_URI) {
  console.error('Database unchanged. MONGODB_URI is not configured for the server.');
  process.exitCode = 1;
} else if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to insert simulation flood zones in production.');
  process.exitCode = 1;
} else {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const now = new Date();
    const operations = sampleZones.map(zone => ({
      updateOne: {
        filter: { sourceApi: 'demo-seed', regionName: zone.regionName },
        update: {
          $set: { ...zone, sourceApi: 'demo-seed', isDemo: true, isActive: true, predictedFloodDate: null, updatedAt: now }
        },
        upsert: true
      }
    }));
    const result = await FloodZone.bulkWrite(operations, { ordered: true });
    console.info(`Upserted ${result.upsertedCount} and updated ${result.modifiedCount} simulation-only flood zones.`);
    console.info('These illustrative polygons are not verified hazard boundaries or official flood advisories.');
  } catch (error) {
    console.error('Could not seed simulation flood zones:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
