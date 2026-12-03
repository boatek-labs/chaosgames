/**
 * Chaos Games â€” website server
 * Zero dependencies: runs on plain Node 18+ (works in Termux too).
 *
 *   node server.js                 -> http://localhost:3000
 *   PORT=8080 ADMIN_KEY=secret node server.js
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const { createFeatures } = require('./features');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const BUILDS = path.join(ROOT, 'builds');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || (process.env.VERCEL ? '' : 'change-me-now');
const SERVERLESS = Boolean(process.env.VERCEL);
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sql;
let dbRevision = 0;
let dbReady;
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 GB per build

const PLATFORMS = ['windows', 'android', 'linux', 'macos', 'web'];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
  ¶»§q«^