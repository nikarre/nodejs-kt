require('dotenv').config();
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./dev.db';
const { PrismaClient } = require('@prisma/client');
const jwtSecret = process.env.JWT_SECRET;
const refreshSecret = process.env.REFRESH_SECRET;
if (!jwtSecret || !refreshSecret || jwtSecret === refreshSecret) throw new Error('Настройте разные JWT_SECRET и REFRESH_SECRET');
module.exports = { prisma: new PrismaClient(), port: Number(process.env.PORT || 3000), jwtSecret, refreshSecret };
