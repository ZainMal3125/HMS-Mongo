const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../config/db');
const User = require('../models/User');

/**
 * Seeds the single hardcoded system administrator account using ADMIN_EMAIL
 * and ADMIN_PASSWORD from backend/.env. Never stores plain-text credentials
 * in source code and enforces a single admin account (idempotent).
 */
const seedAdmin = async () => {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in backend/.env');
  }

  if (adminPassword.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long');
  }

  await connectDB();

  const existingByEmail = await User.findOne({ email: adminEmail });
  if (existingByEmail && existingByEmail.role !== 'admin') {
    throw new Error(`Email ${adminEmail} is already used by a '${existingByEmail.role}' account`);
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  const existingAdmin = await User.findOne({ role: 'admin' });

  if (existingAdmin) {
    existingAdmin.email = adminEmail;
    existingAdmin.passwordHash = passwordHash;
    existingAdmin.fullName = existingAdmin.fullName || 'System Administrator';
    existingAdmin.isActive = true;
    await existingAdmin.save();
    console.log(`[Seed] Updated existing admin account: ${existingAdmin.email}`);
  } else {
    const admin = await User.create({
      email: adminEmail,
      passwordHash,
      role: 'admin',
      fullName: 'System Administrator',
      isActive: true,
    });
    console.log(`[Seed] Created admin account: ${admin.email} (id: ${admin._id})`);
  }
};

seedAdmin()
  .then(async () => {
    await mongoose.connection.close();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[Seed Error]', err.message);
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    process.exit(1);
  });
