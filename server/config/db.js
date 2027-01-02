require('./dns')();

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

// Load .env as a safety net in case this module is required before dotenv ran.
try {
  const path = require('node:path');
  require('dotenv').config({ path: [path.join(__dirname, '../../.env'), path.join(__dirname, '../.env')], quiet: true });
} catch (e) { void e; }
const User = require('../models/User');
const Category = require('../models/Category');
const Product = require('../models/Product');

// Serverless (Vercel) + Atlas free tier (500 connections): keep the pool tiny
// and cache the connecting promise on globalThis so warm invocations reuse a
// single connection instead of opening new pools. Default maxPoolSize is 100
// per instance, which exhausted the cluster (408/500) and caused 503 outages
// on 2026-12-10 and 2026-12-11.
const MONGO_OPTIONS = {
  maxPoolSize: 5,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 8000,
  socketTimeoutMS: 45000
};

let connecting = globalThis.__dnMongooseConnecting || null;
let memoryServer;

function setConnecting(promise) {
  connecting = promise;
  globalThis.__dnMongooseConnecting = promise;
  return promise;
}

mongoose.connection.on('error', err => {
  console.error('[MongoDB Connection Error]', err.message || err);
});

mongoose.connection.on('disconnected', () => {
  setConnecting(null);
});

async function seedAdminIfNeeded() {
  const admins = [
    { email: 'admin@diginepal.com', name: 'Admin' },
    { email: 'prabink721@gmail.com', name: 'Prabin' }
  ];
  for (const item of admins) {
    const existing = await User.findOne({ email: item.email }).lean();
    if (!existing) {
      await User.create({
        id: randomUUID(),
        name: item.name,
        email: item.email,
        password: await bcrypt.hash('admin123', 12),
        role: 'admin',
        is_active: 1,
        auth_version: 0,
        mfa_enabled: false
      });
    }
  }
}

async function seedCatalogIfEmpty() {
  if (await Product.exists({})) return;
  const categories = [
    { id: randomUUID(), name: 'AI Tools', icon: '✦', color: '#B91C1C', sort_order: 1, is_active: 1 },
    { id: randomUUID(), name: 'Design & Media', icon: '◈', color: '#DC2626', sort_order: 2, is_active: 1 },
    { id: randomUUID(), name: 'Cloud & Office', icon: '◇', color: '#991B1B', sort_order: 3, is_active: 1 },
    { id: randomUUID(), name: 'Entertainment', icon: '●', color: '#7F1D1D', sort_order: 4, is_active: 1 },
    { id: randomUUID(), name: 'Security & VPN', icon: '◆', color: '#EF4444', sort_order: 5, is_active: 1 },
    { id: randomUUID(), name: 'Gaming', icon: '🎮', color: '#DC2626', sort_order: 6, is_active: 1 }
  ];
  const existing = await Category.find({}).lean();
  const byName = new Map(existing.map(category => [category.name, category]));
  const catalog = [];
  for (const category of categories) {
    const current = byName.get(category.name);
    if (current) catalog.push(current);
    else { const [created] = await Category.create([category]); catalog.push(created); }
  }
  const idFor = name => catalog.find(category => category.name === name).id;
  await Product.insertMany([
    { id: randomUUID(), name: 'ChatGPT Plus — 1 Month', category_id: idFor('AI Tools'), price: 1200, original_price: 2500, badge: 'Popular', description: 'Advanced AI tools for writing, research, and everyday work.', features: ['Priority access', 'Advanced models', 'Image generation'], sort_order: 1, is_active: 1 },
    { id: randomUUID(), name: 'Canva Pro — 1 Year', category_id: idFor('Design & Media'), price: 1500, original_price: 3000, badge: 'Save 50%', description: 'Design tools and premium templates for your next project.', features: ['Premium templates', 'Brand tools', 'Background remover'], sort_order: 2, is_active: 1 },
    { id: randomUUID(), name: 'Microsoft 365 Personal — 1 Year', category_id: idFor('Cloud & Office'), price: 2200, original_price: 3500, badge: '', description: 'Everyday productivity apps and cloud storage.', features: ['Office apps', 'Cloud storage', 'Multi-device access'], sort_order: 3, is_active: 1 },
    { id: randomUUID(), name: 'Netflix Premium — 1 Month', category_id: idFor('Entertainment'), price: 550, original_price: 800, badge: '', description: 'Premium entertainment access with clear order tracking.', features: ['High quality streaming', 'Simple setup', 'Order updates'], sort_order: 4, is_active: 1 },
    { id: randomUUID(), name: 'ExpressVPN — 1 Year', category_id: idFor('Security & VPN'), price: 1800, original_price: 4000, badge: 'Best value', description: 'Private, reliable access for your connected devices.', features: ['Global locations', 'Device protection', 'Support included'], sort_order: 5, is_active: 1 },
    { id: randomUUID(), name: 'Free Fire Diamonds', category_id: idFor('Gaming'), price: 30, original_price: 35, badge: '🔥 Hot', description: 'Official Free Fire Diamond top-up in Nepal. Direct in-game delivery via Player ID (UID). 25 to 5060 Diamonds, Weekly & Monthly Membership.', features: ['Instant delivery after payment', '100% safe & official top-up (UID only)', 'eSewa, Khalti & Bank QR accepted', '24/7 WhatsApp support in Nepal'], sort_order: 6, is_active: 1 }
  ]);
}

async function healMediaPurposes() {
  try {
    const Media = require('../models/Media');
    const Setting = require('../models/Setting');

    const products = await Product.find({ image_url: { $regex: '/api/media/' } }, 'image_url').lean();
    const mediaIds = products.map(p => {
      const match = p.image_url && p.image_url.match(/\/api\/media\/([a-zA-Z0-9_-]+)/);
      return match ? match[1] : null;
    }).filter(Boolean);

    const settings = await Setting.find({ key: 'payment_qr_url' }).lean();
    settings.forEach(s => {
      const match = s.value && s.value.match(/\/api\/media\/([a-zA-Z0-9_-]+)/);
      if (match) mediaIds.push(match[1]);
    });

    if (mediaIds.length > 0) {
      await Media.updateMany(
        { id: { $in: mediaIds } },
        { $set: { purpose: 'catalog' } }
      );
    }
  } catch (err) {
    void err;
  }
}

// Owner order 2026-12-28: decrease every Digi Nepal product price by 3%
// (round(old * 0.97), .5 up). One-time, idempotent data migration:
// each update only applies while the product still carries its exact
// pre-cut price, and a Setting marker stops it running again after the
// first successful pass. Selling price only — original_price, discount,
// stock, promo codes, auth, orders and checkout are untouched.
const PRICE_CUT_20261228 = [
    { id: '202ff290-d42b-4a1c-b04a-9caa33c89b56', from: 450, to: 437 }, // .com Domain 1 Year
    { id: '6f0d497f-2e23-49e4-9ff1-c9b92304e6e0', from: 99, to: 96 }, // Canva Edu 1 Year
    { id: '9468d362-59a9-4dbf-964d-1f31bbca7fd0', from: 400, to: 388 }, // Canva Pro 1 Month
    { id: 'f712f72c-31da-477a-864b-254a19ec9567', from: 3500, to: 3395 }, // Canva Pro 1 Year
    { id: '29c4ee47-0dd8-4c35-96ef-f35f9de94711', from: 250, to: 243 }, // CapCut Pro (1 Device) 1 Month
    { id: 'fcdef776-72fb-47e8-9faf-b730dc5e2e26', from: 59, to: 57 }, // CapCut Pro (1 Device) 7 Days
    { id: '4597fbfa-7c7e-4332-aab5-8d3d67f85900', from: 350, to: 340 }, // CapCut Pro (2 Devices PC) 1 Month
    { id: '268ea700-2152-4713-8187-e0d1f8f70bba', from: 450, to: 437 }, // CapCut Pro (Activation on Your Gmail) 1 Month
    { id: '414dff4d-b8bc-44ef-9b93-6e1b5a7976f2', from: 1399, to: 1357 }, // ChatGPT Plus (Business Warranty) 1 Month
    { id: 'a32a0f02-b472-4be3-a6ba-91c0796116ea', from: 599, to: 581 }, // ChatGPT Plus (Non-Warranty) 1 Month
    { id: '9f2d8b71-1636-409b-a4d4-02e93e358173', from: 3500, to: 3395 }, // ChatGPT Plus (Original Plan) 1 Month
    { id: 'f99c10e7-b4c0-4f83-bf73-822ddfa10609', from: 949, to: 921 }, // Claude AI API (100M Tokens) 1 Month
    { id: '7572c722-1050-4fcd-99dc-ddd910008305', from: 175, to: 170 }, // Claude AI API (10M Tokens) 1 Month
    { id: '0d7b798f-a043-41bc-a0ae-32094661f41c', from: 75, to: 73 }, // Claude AI API (2M Tokens) 1 Month
    { id: '30ad2f3f-acc6-4ea8-8e12-90e42e0b64b6', from: 499, to: 484 }, // Claude AI API (50M Tokens) 1 Month
    { id: 'be246ef0-acb4-4687-baf5-09ae400a91c9', from: 3500, to: 3395 }, // Claude Pro (Original Plan - On Your Gmail) 1 Month
    { id: 'f323123c-3242-4e2d-b96d-e3aa447ea1b9', from: 450, to: 437 }, // Coursera Premium 1 Year
    { id: '9ed40db1-3055-475f-a59b-a8e8bf543cb9', from: 399, to: 387 }, // ElevenLabs Starter 1 Month
    { id: 'dba7a4fd-15e6-496f-aaf3-53e0bbdf49c3', from: 350, to: 340 }, // ExpressVPN (Mobile + PC) 1 Year
    { id: 'f6959f0e-d8a8-464e-a133-f058c79ca15e', from: 1500, to: 1455 }, // Figma Education Plan 2 Years
    { id: 'c5d256ff-e004-435f-ada9-399383c2c057', from: 350, to: 340 }, // Gemini AI Pro (Family Added) 3 Months
    { id: '468028f5-68c2-4470-9e5c-eb4e886b4715', from: 499, to: 484 }, // Gemini AI Pro 18 Months (Family Added) 18 Months
    { id: '7ee38ade-c57d-40d3-b915-ad5957af56f9', from: 225, to: 218 }, // Gemini Plus (6 Months) 6 Months
    { id: 'e736abf8-4090-4d85-bf5d-36fc04d860de', from: 199, to: 193 }, // Microsoft 365 Plus 1 Year
    { id: '7d7e2348-d73f-4bfb-85cf-3ea6fc8fe704', from: 350, to: 340 }, // Microsoft Office + Windows 10/11 Pro Lifetime
    { id: '5b4483f7-690c-4be6-8f5a-dca7d2563a0b', from: 150, to: 146 }, // Muse AI (1M Tokens, No Warranty) 1 Month
    { id: 'a741c4c5-1258-4e59-a4e1-437f167553f3', from: 250, to: 243 }, // Muse AI (1M Tokens, Warranty) 1 Month
    { id: '9b6c8b44-f40f-49fa-bd46-1710a7eccc67', from: 999, to: 969 }, // Muse AI (30B Tokens) 1 Month
    { id: '8f3af020-a425-460e-b16c-a37d113be874', from: 350, to: 340 }, // Netflix 4K 1 Month
    { id: '1f1ed91b-5c43-4c4e-a773-833424d8cdd4', from: 3950, to: 3832 }, // Netflix 4K (1 Year) 1 Year
    { id: '8afbe220-57fa-494e-9729-cdbeecbec1a0', from: 1000, to: 970 }, // Netflix 4K (3 Months) 3 Months
    { id: 'b6ee5350-91a6-4b70-9828-c55ff5c724bb', from: 1975, to: 1916 }, // Netflix 4K (6 Months) 6 Months
    { id: '93f36c9e-3ad3-4912-90d3-68d1cafe3f89', from: 19, to: 18 }, // Outlook / Hotmail Email Lifetime
    { id: '7ceabf58-dcaf-4468-af71-fd08ea1b4d87', from: 350, to: 340 }, // Prime Video 6 Months
    { id: 'a180cbd9-c7df-4e85-9936-456156331cec', from: 99, to: 96 }, // Prime Video 1 Month
    { id: 'b7506b69-9c45-4ac1-82d1-5fb9032d1823', from: 450, to: 437 }, // Prime Video (Full Account) 6 Months
    { id: '4362c2b1-3353-4d42-806f-c086d0c812b3', from: 250, to: 243 }, // Prime Video (Full Account) 1 Month
    { id: '6fcf0e03-1019-49b8-9a3f-967a3166bf59', from: 3199, to: 3103 }, // Spotify Premium 1 Year
    { id: '7f870d14-3af8-43f4-9c26-55f2ab634b4d', from: 1600, to: 1552 }, // Spotify Premium 6 Months
    { id: '78b0dfac-fbe6-4455-bee3-9a8a81ce1398', from: 250, to: 243 }, // Spotify Premium 1 Month
    { id: '8fc96bfd-920b-4484-bbcb-f3e6329e80f6', from: 900, to: 873 }, // Spotify Premium 3 Months
    { id: 'a5218823-e1d4-43fc-83ea-7a1e1fa66e58', from: 399, to: 387 }, // Spotify Premium (Pre-activated) 3 Months
    { id: 'f727c47c-d070-4e60-a501-83235db9f8cc', from: 350, to: 340 }, // Super Duolingo 1 Year
    { id: '3cd0e568-5216-45b2-90cd-40eda459c4d4', from: 199, to: 193 }, // Windows 10/11 Pro Key Lifetime
    { id: 'bee1cf94-30e8-42b7-9dac-cd065684de4d', from: 150, to: 146 }, // YouTube Premium 1 Month
    { id: 'c3346865-4fda-48a4-a4ad-51abff3eaff5', from: 250, to: 243 }, // YouTube Premium (Full Account) 1 Month
];

async function applyPriceCut20261228() {
  try {
    const Setting = require('../models/Setting');
    const marker = await Setting.findOne({ key: 'price_cut_3pct_20261228' }).lean();
    if (marker) return;
    await Product.bulkWrite(PRICE_CUT_20261228.map(row => ({
      updateOne: {
        filter: { id: row.id, price: row.from },
        update: { $set: { price: row.to } }
      }
    })));
    const Campaign = require('../models/Campaign');
    await Campaign.updateMany(
      { subtitle: 'Netflix 1 Month at just Rs 350 — limited time' },
      { $set: { subtitle: 'Netflix 1 Month at just Rs 340 — limited time' } }
    );
    await Setting.updateOne(
      { key: 'price_cut_3pct_20261228' },
      { $set: { value: 'applied' } },
      { upsert: true }
    );
    console.log('[PriceCut] 3% price decrease applied to Digi Nepal catalog');
  } catch (err) {
    console.error('[PriceCut] failed:', err.message);
  }
}

// Owner order 2026-12-30: ChatGPT Plus has only two plans —
// Business Rs 2,200 and Original Rs 3,500 (1 Month). Non-Warranty
// plan is deactivated (not deleted, order history preserved).
// One-time, idempotent via Setting marker.
async function applyChatGPTPlans20261230() {
  try {
    const Setting = require('../models/Setting');
    const marker = await Setting.findOne({ key: 'chatgpt_plans_20261230' }).lean();
    if (marker) return;
    await Product.updateOne(
      { id: '414dff4d-b8bc-44ef-9b93-6e1b5a7976f2' },
      { $set: { name: 'ChatGPT Plus (Business)', price: 2200, duration: '1 Month', is_active: 1, description: 'ChatGPT Plus (Business) — 1 Month, activated on customer\'s Gmail.' } }
    );
    await Product.updateOne(
      { id: '9f2d8b71-1636-409b-a4d4-02e93e358173' },
      { $set: { name: 'ChatGPT Plus (Original)', price: 3500, duration: '1 Month', is_active: 1, description: 'ChatGPT Plus (Original) — 1 Month official plan with instant delivery.' } }
    );
    await Product.updateOne(
      { id: 'a32a0f02-b472-4be3-a6ba-91c0796116ea' },
      { $set: { is_active: 0 } }
    );
    await Setting.updateOne(
      { key: 'chatgpt_plans_20261230' },
      { $set: { value: 'applied' } },
      { upsert: true }
    );
    console.log('[ChatGPT] Business Rs 2200 / Original Rs 3500 applied, Non-Warranty deactivated');
  } catch (err) {
    console.error('[ChatGPT] failed:', err.message);
  }
}

// Owner order 2027-01-02: Spotify Premium 1 Month (own-email variant)
// Rs 250 on Digi Nepal. One-time, idempotent via Setting marker; only
// applies while the product still carries Rs 243. Other Spotify
// durations, stock, auth, orders and checkout are untouched.
async function applySpotifyPremium250_20270102() {
  try {
    const Setting = require('../models/Setting');
    const marker = await Setting.findOne({ key: 'spotify_premium_1m_250_20270102' }).lean();
    if (marker) return;
    await Product.updateOne(
      { id: '78b0dfac-fbe6-4455-bee3-9a8a81ce1398', price: 243 },
      { $set: { price: 250 } }
    );
    await Setting.updateOne(
      { key: 'spotify_premium_1m_250_20270102' },
      { $set: { value: 'applied' } },
      { upsert: true }
    );
    console.log('[Spotify] Premium 1 Month Rs 250 applied');
  } catch (err) {
    console.error('[Spotify] failed:', err.message);
  }
}

function connectDB() {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose.connection);
  if (connecting) return connecting;

  function startLocalMemory() {
    let MongoMemoryServer;
    try {
      MongoMemoryServer = require('mongodb-memory-server').MongoMemoryServer;
    } catch {
      setConnecting(Promise.reject(new Error(
        'MONGO_URI is not set and mongodb-memory-server is not available. ' +
        'Set MONGO_URI for production or install devDependencies for local dev.'
      )));
      return connecting;
    }

    const fs = require('node:fs');
    const path = require('node:path');
    const databasePath = process.env.NODE_ENV === 'test'
      ? path.join(__dirname, '../../.local-data/test-mongodb-' + process.pid)
      : path.join(__dirname, '../../.local-data/mongodb');
    try { fs.mkdirSync(databasePath, { recursive: true }); } catch (e) { void e; }
    setConnecting(MongoMemoryServer.create({
      instance: { dbPath: databasePath, dbName: 'digi-nepal' }
    })
      .then(server => {
        memoryServer = server;
        return mongoose.connect(server.getUri(), MONGO_OPTIONS);
      })
      .then(async () => {
        await seedAdminIfNeeded();
        await seedCatalogIfEmpty();
        await healMediaPurposes();
      })
      .catch(error => {
        setConnecting(null);
        memoryServer = null;
        throw error;
      }));

    return connecting;
  }

  if (process.env.MONGO_URI && process.env.NODE_ENV !== 'test') {
    setConnecting(mongoose.connect(process.env.MONGO_URI, MONGO_OPTIONS)
      .then(async conn => {
        await seedAdminIfNeeded();
        await seedCatalogIfEmpty();
        await healMediaPurposes();
        await applyPriceCut20261228();
        await applyChatGPTPlans20261230();
        await applySpotifyPremium250_20270102();
        return conn;
      })
      .catch(async error => {
        setConnecting(null);
        if (process.env.NODE_ENV === 'production') throw error;
        if (error.message && error.message.includes('querySrv')) {
          // ISP DNS often refuses SRV lookups. Switch DNS servers and retry
          // once before falling back to the local database.
          console.warn('[MongoDB] SRV lookup failed (' + error.message + '). Retrying with 8.8.8.8 / 1.1.1.1 DNS...');
          try {
            const dns = require('node:dns');
            dns.setServers(['8.8.8.8', '1.1.1.1']);
            await new Promise(resolve => setImmediate(resolve));
            const retry = await mongoose.connect(process.env.MONGO_URI, MONGO_OPTIONS);
            await seedAdminIfNeeded();
            await seedCatalogIfEmpty();
            await healMediaPurposes();
            await applyPriceCut20261228();
        await applyChatGPTPlans20261230();
            await applySpotifyPremium250_20270102();
            return retry;
          } catch (retryError) {
            setConnecting(null);
            console.warn('[MongoDB] Retry failed (' + retryError.message + '). Falling back to local database...');
            return startLocalMemory();
          }
        }
        console.warn(`[MongoDB] Remote connection failed (${error.message}). Falling back to local database...`);
        return startLocalMemory();
      }));
    return connecting;
  }

  return startLocalMemory();
}

connectDB.close = async function close() {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
  memoryServer = null;
  setConnecting(null);
};

connectDB.connectDatabase = connectDB;
module.exports = connectDB;
module.exports.connectDatabase = connectDB;
