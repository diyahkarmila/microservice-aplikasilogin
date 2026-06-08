const express = require('express');
const mysql2 = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

// ─────────────────────────────────────────────
// Middleware
// ─────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Session configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'microservice-secret-key-2024',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
}));

// ─────────────────────────────────────────────
// Database Connection Pool
// ─────────────────────────────────────────────
let db;

async function connectDB() {
  const maxRetries = 15;
  let attempt = 0;

  while (attempt < maxRetries) {
    try {
      db = await mysql2.createPool({
        host: process.env.DB_HOST || 'db',
        port: parseInt(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || 'appuser',
        password: process.env.DB_PASSWORD || 'apppassword',
        database: process.env.DB_NAME || 'logindb',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      });

      // Test connection
      const conn = await db.getConnection();
      await conn.ping();
      conn.release();

      console.log(`✅ Database connected successfully (attempt ${attempt + 1})`);
      return;
    } catch (err) {
      attempt++;
      console.log(`❌ DB connection attempt ${attempt}/${maxRetries} failed: ${err.message}`);
      if (attempt < maxRetries) {
        await new Promise(res => setTimeout(res, 3000));
      }
    }
  }
  throw new Error('Could not connect to database after maximum retries');
}

// ─────────────────────────────────────────────
// Initialize Database Schema
// ─────────────────────────────────────────────
async function initDB() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(50) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('✅ Database schema initialized');
}

// ─────────────────────────────────────────────
// Auth Middleware
// ─────────────────────────────────────────────
function requireAuth(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  res.redirect('/login.html');
}

// ─────────────────────────────────────────────
// API Routes
// ─────────────────────────────────────────────

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    server: os.hostname(),
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Server info (untuk menunjukkan load balancing)
app.get('/api/server-info', (req, res) => {
  res.json({
    hostname: os.hostname(),
    platform: os.platform(),
    pid: process.pid
  });
});

// ── REGISTER ──────────────────────────────────
app.post('/api/register', async (req, res) => {
  try {
    const { username, password, confirm_password } = req.body;

    // Validasi input
    if (!username || !password || !confirm_password) {
      return res.status(400).json({ success: false, message: 'Semua field harus diisi' });
    }

    if (username.length < 3 || username.length > 50) {
      return res.status(400).json({ success: false, message: 'Username harus 3-50 karakter' });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password minimal 6 karakter' });
    }

    if (password !== confirm_password) {
      return res.status(400).json({ success: false, message: 'Password dan konfirmasi password tidak cocok' });
    }

    // Cek username sudah ada
    const [existing] = await db.execute(
      'SELECT id FROM users WHERE username = ?',
      [username.trim()]
    );

    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'Username sudah digunakan' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Simpan user
    await db.execute(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [username.trim(), hashedPassword]
    );

    res.status(201).json({ success: true, message: 'Registrasi berhasil! Silakan login.' });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server' });
  }
});

// ── LOGIN ─────────────────────────────────────
app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password harus diisi' });
    }

    // Cari user
    const [users] = await db.execute(
      'SELECT id, username, password FROM users WHERE username = ?',
      [username.trim()]
    );

    if (users.length === 0) {
      return res.status(401).json({ success: false, message: 'Username atau password salah' });
    }

    const user = users[0];

    // Verifikasi password
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ success: false, message: 'Username atau password salah' });
    }

    // Buat session
    req.session.userId = user.id;
    req.session.username = user.username;

    res.json({
      success: true,
      message: 'Login berhasil!',
      user: { id: user.id, username: user.username }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server' });
  }
});

// ── LOGOUT ────────────────────────────────────
app.post('/api/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ success: false, message: 'Gagal logout' });
    }
    res.clearCookie('connect.sid');
    res.json({ success: true, message: 'Logout berhasil' });
  });
});

// ── DASHBOARD DATA ────────────────────────────
app.get('/api/me', requireAuth, async (req, res) => {
  try {
    const [users] = await db.execute(
      'SELECT id, username, created_at FROM users WHERE id = ?',
      [req.session.userId]
    );

    if (users.length === 0) {
      req.session.destroy();
      return res.status(401).json({ success: false, message: 'User tidak ditemukan' });
    }

    res.json({
      success: true,
      user: users[0],
      server: os.hostname()
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ success: false, message: 'Terjadi kesalahan server' });
  }
});

// ── REDIRECT ROUTES ───────────────────────────
app.get('/', (req, res) => {
  if (req.session && req.session.userId) {
    return res.redirect('/dashboard.html');
  }
  res.redirect('/login.html');
});

app.get('/dashboard', requireAuth, (req, res) => {
  res.redirect('/dashboard.html');
});

// ─────────────────────────────────────────────
// Start Server
// ─────────────────────────────────────────────
async function startServer() {
  try {
    console.log('🚀 Starting Microservice Login App...');
    await connectDB();
    await initDB();

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`✅ Server running on port ${PORT}`);
      console.log(`📦 Hostname: ${os.hostname()}`);
      console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
