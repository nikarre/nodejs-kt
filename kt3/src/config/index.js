require('dotenv').config();
if (!process.env.DATABASE_URL) process.env.DATABASE_URL = 'file:./dev.db';
const { PrismaClient } = require('@prisma/client');
module.exports = { prisma: new PrismaClient(), port: Number(process.env.PORT || 3000) };
