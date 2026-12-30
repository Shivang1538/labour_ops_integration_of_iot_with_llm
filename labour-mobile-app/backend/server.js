// ===================== IMPORTS =====================
require('dotenv').config(); // Load environment variables
const express = require("express");
const fs = require("fs").promises;
const path = require("path");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const { execFile, exec } = require("child_process"); // FIXED: Keep exec for background processes
const axios = require("axios");
const FormData = require("form-data");
const rateLimit = require("express-rate-limit");
const { getClientIp } = require("express-rate-limit");
const helmet = require("helmet");
const morgan = require("morgan");
const Joi = require("joi");
const { parsePhoneNumber } = require("libphonenumber-js");

// ===================== APP SETUP =====================
const app = express();
const PORT = process.env.BACKEND_PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || "development";

// Security middleware
app.use(helmet()); // Add security headers
app.use(morgan("combined")); // Request logging

// CORS Configuration - FIXED: Don't allow all origins
const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:19000",
  process.env.MOBILE_API_URL || "http://192.168.18.2:5000",
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked request from origin: ${origin}`);
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE"],
}));

app.use(express.json({ limit: "10mb" }));

// ===================== ENVIRONMENT VARIABLES =====================
const JWT_SECRET = process.env.JWT_SECRET || "fallback-secret-change-immediately";
const BOT_SECRET = process.env.BOT_SECRET || "fallback-bot-secret-change-immediately";
const PYTHON_SERVICE_URL = process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:5001";

// Validate critical env vars on startup
if (NODE_ENV === "production") {
  if (JWT_SECRET.includes("fallback") || BOT_SECRET.includes("fallback")) {
    console.error("❌ CRITICAL: Hardcoded secrets detected in production! Set JWT_SECRET and BOT_SECRET in .env");
    process.exit(1);
  }
}

// ===================== RATE LIMITING - FIXED =====================
// Use default key generator for proper IPv6 support
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.RATE_LIMIT_LOGIN_MAX || 5, // 5 attempts
  message: "Too many login attempts, please try again later",
  skip: (req) => process.env.NODE_ENV !== "production", // Disable in development
});

const apiLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || 60000),
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || 100),
  skip: (req) => process.env.NODE_ENV !== "production", // Disable in development
});

const faceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.RATE_LIMIT_FACE_MAX || 10,
  message: "Too many face recognition requests",
  skip: (req) => process.env.NODE_ENV !== "production", // Disable in development
});

app.use("/api/", apiLimiter); // Apply rate limiting to all API routes

// ===================== DEFAULT SKILL RATES =====================
const SKILL_RATES = {
  "Unskilled Labour / Helper": 60,
  "Mason Helper / Semi-skilled": 70,
  "Mason (Rajmistri)": 100,
  "Carpenter": 100,
  "Steel Fixer / Bar Bender": 100,
  "Electrician (Site)": 110,
  "Plumber (Site)": 110,
  "Painter (Finishing Labour)": 80,
  "Tile / Marble Fitter": 100,
  "Machine Operator": 125,
};

// ===================== JSON FILE DATABASE LOCATIONS =====================
const ATTENDANCE_FILE = path.join(__dirname, "data", "attendance.json");
const LABOURS_FILE = path.join(__dirname, "data", "labours.json");
const USERS_FILE = path.join(__dirname, "data", "users.json");

// Create logs directory if it doesn't exist
const LOGS_DIR = path.join(__dirname, "logs");
try {
  if (!require("fs").existsSync(LOGS_DIR)) {
    require("fs").mkdirSync(LOGS_DIR, { recursive: true });
  }
} catch (err) {
  console.warn("[Logs] Could not create logs directory:", err.message);
}

// ===================== INPUT VALIDATION SCHEMAS - FIXED =====================
const phoneRegex = /^[+]?[\d\s\-()]{10,15}$/;

const labourValidationSchema = Joi.object({
  labourId: Joi.string().alphanum().length(8).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  phoneNumber: Joi.string().regex(phoneRegex).required(),
  email: Joi.string().email().optional().allow(null, ""),
  skill: Joi.string().valid(...Object.keys(SKILL_RATES)).required(),
  hourlyRate: Joi.number().positive().required(),
});

const attendanceValidationSchema = Joi.object({
  labourId: Joi.string().alphanum().length(8).required(),
  date: Joi.string().regex(/^\d{4}-\d{2}-\d{2}$/).required(),
  inTime: Joi.string().regex(/^\d{2}:\d{2}$/).required(),
  outTime: Joi.string().regex(/^\d{2}:\d{2}$/).optional().allow(null),
});

const loginValidationSchema = Joi.object({
  username: Joi.string().trim().min(3).max(30).required(),
  password: Joi.string().min(6).max(128).required(),
});

// ===================== PHONE NUMBER NORMALIZATION - FIXED =====================
function normalizePhoneNumber(phone) {
  try {
    const parsed = parsePhoneNumber(phone, "IN");
    if (!parsed || !parsed.isValid()) {
      // Try without region for international numbers
      const alt = parsePhoneNumber(phone);
      return alt?.isValid() ? alt.format("E.164") : null;
    }
    return parsed.format("E.164"); // Returns '+919876543210'
  } catch (e) {
    // Fallback: extract 10 digits and assume India
    const digits = String(phone).replace(/\D/g, "");
    if (digits.length === 10) return `+91${digits}`; // FIXED: Always include + for E.164 format
    if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`; // FIXED: Always include + for E.164 format
    return null;
  }
}

// ===================== REQUEST VALIDATION MIDDLEWARE =====================
const validateRequest = (schema) => (req, res, next) => {
  const { error, value } = schema.validate(req.body, { stripUnknown: true });
  if (error) {
    return res.status(400).json({
      error: "Validation failed",
      details: error.details[0].message,
    });
  }
  req.validatedBody = value;
  next();
};

// ===================== JSON FILE HELPERS =====================
async function readJson(filePath) {
  try {
    const data = await fs.readFile(filePath, "utf-8");
    return JSON.parse(data || "[]");
  } catch (err) {
    if (err.code === "ENOENT") {
      await fs.writeFile(filePath, "[]", "utf-8");
      return [];
    }
    throw err;
  }
}

async function writeJson(filePath, data) {
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

async function getLabourById(labourId) {
  const labours = await readJson(LABOURS_FILE);
  return labours.find((l) => l.labourId === labourId) || null;
}

// ===================== PAYMENT FORMULA =====================
function computePay(durationMinutes, hourlyRate) {
  if (!hourlyRate || durationMinutes == null) return null;
  const hours = durationMinutes / 60;
  return Math.round(hours * hourlyRate);
}

// ===================== AUTH HELPERS =====================
async function readUsers() {
  return await readJson(USERS_FILE);
}
async function writeUsers(users) {
  await writeJson(USERS_FILE, users);
}

function signToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      username: user.username,
      role: user.role,
      labourId: user.labourId || null,
      name: user.name || null,
    },
    JWT_SECRET,
    { expiresIn: "8h" }
  );
}

function authMiddleware(req, res, next) {
  // Allow WhatsApp Bot to bypass with a secret key - FIXED: Use environment variable
  const botSecret = req.headers["x-secret-key"];
  if (botSecret && botSecret === BOT_SECRET) {
    req.user = { role: "worker", username: "whatsapp_bot", isWhatsApp: true };
    return next();
  }

  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) return res.status(401).json({ error: "Token missing" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
}

// ===================== AUTH ROUTES =====================

// Check if admin exists
app.get("/api/auth/has-admin", async (req, res) => {
  const users = await readUsers();
  res.json({ hasAdmin: users.some((u) => u.role === "admin") });
});

// ===================== PUBLIC ROUTES (No Auth Needed) =====================

// Lookup labour by phone number (used by WhatsApp bot)

// Register Admin (Only First Time)
app.post("/api/auth/register-admin", async (req, res) => {
  const { username, password, name } = req.body;

  if (!username || !password || !name)
    return res.status(400).json({ error: "Missing required fields" });

  const users = await readUsers();

  if (users.some((u) => u.role === "admin"))
    return res.status(400).json({ error: "Admin already exists" });

  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase()))
    return res.status(400).json({ error: "Username already taken" });

  const hash = await bcrypt.hash(password, 10);

  const newUser = {
    id: uuidv4(),
    username,
    passwordHash: hash,
    role: "admin",
    labourId: null,
    name,
  };

  users.push(newUser);
  await writeUsers(users);

  res.status(201).json({ token: signToken(newUser), user: newUser });
});

// Login
app.post("/api/auth/login", loginLimiter, validateRequest(loginValidationSchema), async (req, res) => {
  const { username, password } = req.validatedBody;

  try {
    const users = await readUsers();

    const user = users.find(
      (u) => u.username.toLowerCase() === username.toLowerCase()
    );

    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    res.json({ token: signToken(user), user: { id: user.id, username: user.username, name: user.name, role: user.role } });
  } catch (error) {
    console.error("[Login Error]:", error.message);
    res.status(500).json({ error: "Login failed" });
  }
});

// Current Logged User Info
app.get("/api/auth/me", authMiddleware, async (req, res) => {
  res.json({ user: req.user });
});

// Register Worker (Only admin)
app.post(
  "/api/auth/register-worker",
  authMiddleware,
  adminOnly,
  async (req, res) => {
    const { username, password, name, labourId } = req.body;
    if (!username || !password || !name || !labourId)
      return res.status(400).json({ error: "Missing required fields" });

    const users = await readUsers();

    if (users.some((u) => u.username.toLowerCase() === username.toLowerCase()))
      return res.status(400).json({ error: "Username already taken" });

    const hash = await bcrypt.hash(password, 10);

    const newUser = {
      id: uuidv4(),
      username,
      passwordHash: hash,
      role: "worker",
      labourId,
      name,
    };

    users.push(newUser);
    await writeUsers(users);

    res.status(201).json(newUser);
  }
);

// ===================== LABOUR MASTER DATA =====================

// GET All labours (Admin only)
app.get("/api/labours", authMiddleware, adminOnly, async (req, res) => {
  const labours = await readJson(LABOURS_FILE);
  res.json({ labours, skillRates: SKILL_RATES });
});

// ADD / EDIT Labour (Admin only)
app.post("/api/labours", authMiddleware, adminOnly, async (req, res) => {
  // Validate request using the labour schema
  const { error, value } = labourValidationSchema.validate(req.body, { stripUnknown: true });
  if (error) {
    return res.status(400).json({
      error: "Validation failed",
      details: error.details[0].message,
    });
  }

  const { labourId, name, skill, hourlyRate, phoneNumber } = value;
  const labours = await readJson(LABOURS_FILE);
  const existingIndex = labours.findIndex((l) => l.labourId === labourId);

  const finalRate =
    typeof hourlyRate === "number" && hourlyRate > 0
      ? hourlyRate
      : SKILL_RATES[skill] || 60;

  // Normalize phone number before storing
  let normalizedPhone = null;
  if (phoneNumber) {
    normalizedPhone = normalizePhoneNumber(phoneNumber);
    if (!normalizedPhone) {
      return res.status(400).json({ error: "Invalid phone number format" });
    }
  }

  const labourData = { 
    labourId, 
    name, 
    skill, 
    hourlyRate: finalRate,
    phoneNumber: normalizedPhone || null 
  };

  if (existingIndex >= 0) labours[existingIndex] = labourData;
  else labours.push(labourData);

  await writeJson(LABOURS_FILE, labours);

  // Proactive WhatsApp Welcome (Triggered on Registration/Update)
  if (labourData.phoneNumber) {
    let cleanPhone = String(labourData.phoneNumber).replace(/\D/g, ''); // Remove non-digits
    if (cleanPhone.length === 10) cleanPhone = "91" + cleanPhone; // Add India prefix if missing
    
    console.log(`[Backend] Attempting to send WhatsApp greeting to ${cleanPhone}`);
    axios.post("http://127.0.0.1:5002/send-message", {
      phone: cleanPhone,
      message: `नमस्ते ${labourData.name}! 🙏\n\n👋 आप BuildEx की AI सहायक से बात कर रहे हैं।\n\nआपका registration BuildEx system में हो गया है। \n\nआप मुझसे WhatsApp पर:\n📍 हाज़िरी (Attendance)\n💰 पैसा/पगार (Salary)\n❓ कोई भी सवाल\n\nपूछ सकते हैं। Bas 'hi' लिखकर शुरुआत करें।\n\n---\n\nNamaste ${labourData.name}! 🙏\n\n👋 You are chatting with BuildEx AI Assistant.\n\nYour registration in BuildEx system is complete. \n\nYou can ask me about:\n📍 Attendance\n💰 Salary\n❓ Any questions\n\nJust type 'hi' to get started!`
    }).catch(e => console.log("[Backend] WhatsApp Greeting Error:", e.message));
  }

  res.json(labourData);
});

// Delete labour (Admin only)
app.delete(
  "/api/labours/:labourId",
  authMiddleware,
  adminOnly,
  async (req, res) => {
    const { labourId } = req.params;
    
    try {
        // 1. Remove from labours.json
        const labours = await readJson(LABOURS_FILE);
        const filteredLabours = labours.filter((l) => l.labourId !== labourId);
        await writeJson(LABOURS_FILE, filteredLabours);

        // 2. Remove associated worker login accounts
        const users = await readUsers();
        const filteredUsers = users.filter((u) => u.labourId !== labourId);
        await writeUsers(filteredUsers);

        // 3. Delete Facial Recognition Dataset Folder
        const datasetDir = path.join(__dirname, "..", "python-face", "dataset", labourId);
        try {
            // Using a recursive rimraf-like approach
            await fs.rm(datasetDir, { recursive: true, force: true });
            console.log(`[Cleanup] Deleted face dataset for ${labourId}`);
        } catch (dirErr) {
            console.warn(`[Cleanup] Dataset folder not found or already deleted: ${labourId}`);
        }

        // 4. Trigger Model Re-training in background
        const pythonScript = path.join(__dirname, "..", "python-face", "train_model.py");
        const cwd = path.join(__dirname, "..", "python-face");

        exec(`python "${pythonScript}"`, { cwd, env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } }, async (error, stdout, stderr) => {
            if (error) {
                console.error(`[Cleanup Train Error]: ${error.message}`);
            } else {
                console.log(`[Cleanup Train Success]: ${labourId} removed from model.`);
                // Ping Python server to reload in-memory embeddings
                try {
                    await axios.post('http://127.0.0.1:5001/reload');
                    console.log("[Node] Python daemon reloaded after cleanup.");
                } catch (pingErr) {
                    console.error("[Node] Error pinging Python to reload after cleanup:", pingErr.message);
                }
            }
        });

        res.json({ success: true, message: "Labour and associated data fully removed." });
    } catch (err) {
        console.error("Master Delete Error:", err);
        res.status(500).json({ error: "Failed to fully delete labour data" });
    }
  }
);

// ========= PUBLIC LABOUR APIS FOR PYTHON/CAMERA (NO AUTH) =========

// Get single labour by ID (used by register_person.py)
app.get("/api/public/labour/:labourId", async (req, res) => {
  try {
    const labour = await getLabourById(req.params.labourId);
    if (!labour) {
      return res.json({ exists: false });
    }
    res.json({ exists: true, labour });
  } catch (err) {
    console.error("Error in public labour get:", err);
    res.status(500).json({ error: "Failed to fetch labour" });
  }
});

// Get single labour by Phone Number
app.get("/api/public/labour-by-phone/:phone", async (req, res) => {
  try {
    const labours = await readJson(LABOURS_FILE);
    // FIXED: Use proper phone normalization
    const incomingNormalized = normalizePhoneNumber(req.params.phone);
    
    if (!incomingNormalized) {
      return res.json({ exists: false, error: "Invalid phone number format" });
    }
    
    const labour = labours.find(l => {
      const storedNormalized = normalizePhoneNumber(l.phoneNumber);
      return storedNormalized === incomingNormalized;
    });
    
    if (!labour) return res.json({ exists: false });
    res.json({ exists: true, labour });
  } catch (err) {
    console.error("[Labour Lookup Error]:", err.message);
    res.status(500).json({ exists: false, error: "Server error" });
  }
});

// Unified Context Endpoint for n8n (Secure via secret key)
app.get("/api/public/worker-context-by-phone/:phone", async (req, res) => {
  const { secret } = req.query;
  if (!secret || secret !== BOT_SECRET) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const labours = await readJson(LABOURS_FILE);
    const normalizedPhone = normalizePhoneNumber(req.params.phone);
    
    if (!normalizedPhone) {
      return res.json({ exists: false });
    }
    
    const labour = labours.find(l => normalizePhoneNumber(l.phoneNumber) === normalizedPhone);
    
    if (!labour) return res.json({ exists: false });

    const context = await getWorkerContext(labour.labourId);
    res.json({ exists: true, context });
  } catch (err) {
    console.error("Error fetching context for n8n:", err);
    res.status(500).json({ error: "Context fetch failed" });
  }
});

// Create / update labour from Python (first-time registration, no auth)
app.post("/api/public/labours", async (req, res) => {
  try {
    // Validate using labour schema
    const { error, value } = labourValidationSchema.validate(req.body, { stripUnknown: true });
    if (error) {
      return res.status(400).json({
        error: "Validation failed",
        details: error.details[0].message,
      });
    }

    const { labourId, name, skill, hourlyRate, phoneNumber } = value;
    const labours = await readJson(LABOURS_FILE);
    const existingIndex = labours.findIndex((l) => l.labourId === labourId);

    const finalHourlyRate =
      typeof hourlyRate === "number" && hourlyRate > 0
        ? hourlyRate
        : SKILL_RATES[skill] || 60;

    // Normalize phone number before storing
    let normalizedPhone = null;
    if (phoneNumber) {
      normalizedPhone = normalizePhoneNumber(phoneNumber);
      if (!normalizedPhone) {
        return res.status(400).json({ error: "Invalid phone number format" });
      }
    }

    const labourData = {
      labourId,
      name,
      skill,
      hourlyRate: finalHourlyRate,
      phoneNumber: normalizedPhone || null,
    };

    if (existingIndex >= 0) {
      labours[existingIndex] = labourData;
    } else {
      labours.push(labourData);
    }

    await writeJson(LABOURS_FILE, labours);

    // Proactive WhatsApp Welcome (Triggered on Registration/Update)
    if (labourData.phoneNumber) {
      let whatsappPhone = String(labourData.phoneNumber).replace(/\D/g, '');
      if (whatsappPhone.length === 10) whatsappPhone = "91" + whatsappPhone; // Add India prefix if missing
      console.log(`[Backend] Attempting to send WhatsApp greeting to ${whatsappPhone}`);
      axios.post("http://127.0.0.1:5002/send-message", {
        phone: whatsappPhone,
        message: `नमस्ते ${labourData.name}! 🙏\n\n👋 आप BuildEx की AI सहायक से बात कर रहे हैं।\n\nआपका registration BuildEx system में हो गया है। \n\nआप मुझसे WhatsApp पर:\n📍 हाज़िरी (Attendance)\n💰 पैसा/पगार (Salary)\n❓ कोई भी सवाल\n\nपूछ सकते हैं। Bas 'hi' लिखकर शुरुआत करें।`
      }).catch(e => console.log("[Backend] WhatsApp Greeting Error:", e.message));
    }

    res.status(201).json({ success: true, labour: labourData });
  } catch (err) {
    console.error("Error in public labour save:", err);
    res.status(500).json({ error: "Failed to save labour" });
  }
});

// ===================== FACE UPLOAD & RECOGNITION PIPELINE =====================

// FIXED: File upload validation
const fileFilter = (req, file, cb) => {
  const allowedMimes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedMimes.includes(file.mimetype)) {
    return cb(new Error(`Invalid file type. Only JPEG, PNG, WebP allowed. Got: ${file.mimetype}`));
  }
  // Check file extension matches MIME type
  const ext = path.extname(file.originalname).toLowerCase();
  const validExts = [".jpg", ".jpeg", ".png", ".webp"];
  if (!validExts.includes(ext)) {
    return cb(new Error(`Invalid file extension: ${ext}. Use .jpg, .png, or .webp`));
  }
  cb(null, true);
};

// Configure Multer for face sample upload
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    // If it's a batch upload
    if (req.params.labourId) {
      const dir = path.join(__dirname, "..", "python-face", "dataset", req.params.labourId);
      await fs.mkdir(dir, { recursive: true });
      cb(null, dir);
    } else {
      // Temporary storage for live recognition
      const tempDir = path.join(__dirname, "temp");
      await fs.mkdir(tempDir, { recursive: true });
      cb(null, tempDir);
    }
  },
  filename: (req, file, cb) => {
    // Use precise timestamps + random for uniqueness
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1e9) + ".jpg");
  },
});

// FIXED: Added file size limit and filter
const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: process.env.MAX_FILE_SIZE || 5 * 1024 * 1024, // 5MB default
    files: 50, // Max 50 files per request
  },
});

// 1. Upload multiple faces (Registration Batch)
// FIXED: Added input validation on labourId
app.post("/api/public/upload-faces/:labourId", faceLimiter, upload.array("images", 50), (req, res) => {
  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: "No images provided" });
  }
  
  // FIXED: Validate labourId format
  const labourId = req.params.labourId;
  if (!/^[a-zA-Z0-9]{1,20}$/.test(labourId)) {
    // Delete uploaded files
    req.files.forEach(f => fs.unlink(f.path, () => {}));
    return res.status(400).json({ error: "Invalid labourId format" });
  }
  const pythonScript = path.join(__dirname, "..", "python-face", "train_model.py");
  const cwd = path.join(__dirname, "..", "python-face"); // ensure python script runs in right cwd

  console.log(`[Upload] Received ${req.files.length} images for ${labourId}`);
  
  // Only trigger Background Python Training if requested (usually on the last batch)
  if (req.query.train === 'true') {
      exec(`python "${pythonScript}"`, { cwd, env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } }, async (error, stdout, stderr) => {
        if (error) {
          console.error(`[Train Error]: ${error.message}`);
        } else {
          console.log(`[Train Output]: ${stdout}`);
          
          // Ping the Python server to reload the embeddings in VRAM!
          try {
              await axios.post('http://127.0.0.1:5001/reload');
              console.log("[Node] Told Python daemon to reload embeddings successfully!");
          } catch (pingErr) {
              console.error("[Node] Error pinging Python to reload:", pingErr.message);
          }
        }
      });
  }

  return res.json({
    success: true,
    message: `Successfully uploaded ${req.files.length} images. ${req.query.train === 'true' ? 'Training triggered.' : 'More batches expected.'}`,
  });
});

// 2. Recognize single face (Live Verification)
app.post("/api/public/recognize-face", faceLimiter, (req, res, next) => {
  console.log(`[NODE] Received recognize-face request at ${new Date().toISOString()}`);
  next();
}, upload.single("image"), async (req, res) => {
  console.log("[NODE] Image upload complete, starting recognition...");
  if (!req.file) {
    return res.status(400).json({ error: "No image provided" });
  }

  const imgPath = req.file.path;
  
  try {
      // 1. Read the image we just saved from the Request
      const fileStream = require("fs").createReadStream(imgPath);
      
      // 2. Build form data
      const formData = new FormData();
      formData.append('image', fileStream);

      // 3. Send over LocalHTTP to the permanent Python Flask Server
      const pythonResponse = await axios.post('http://127.0.0.1:5001/recognize', formData, {
          headers: {
              ...formData.getHeaders(),
          },
          timeout: 10000 // Increased for stable AI processing
      });

      console.log(`[NODE] Recognition result: ${pythonResponse.data.match?.name} (Conf: ${pythonResponse.data.match?.confidence}%)`);
      return res.json(pythonResponse.data);
      
  } catch (error) {
      console.error("[NODE] Recognition Pipeline Error:", error.message);
      if (error.response && error.response.data) {
          console.error("[NODE] Python Error Payload:", error.response.data);
          return res.status(error.response.status || 500).json(error.response.data);
      }
      return res.status(500).json({ 
        error: "Face recognition backend failed.", 
        details: error.message 
      });
  } finally {
       // Clean up temporary image
       try {
         await fs.unlink(imgPath);
       } catch (e) {
         console.error("[Cleanup Error]", e);
       }
  }
});

// ===================== ATTENDANCE =====================

// Get Attendance (Admin: all | Worker: own)
app.get("/api/attendance", authMiddleware, async (req, res) => {
  const records = await readJson(ATTENDANCE_FILE);

  if (req.user.role === "admin") return res.json(records);

  if (req.user.role === "worker")
    return res.json(records.filter((r) => r.labourId === req.user.labourId));

  res.json([]);
});

// Manual Attendance (admin only)
app.post("/api/attendance", authMiddleware, adminOnly, async (req, res) => {
  const { labourId, name, date, inTime, outTime, durationMinutes } = req.body;

  if (!labourId || !name || !date || !inTime)
    return res.status(400).json({ error: "Missing required fields" });

  const labour = await getLabourById(labourId);
  const hourlyRate = labour ? labour.hourlyRate : null;

  let finalDuration = durationMinutes;
  if (!finalDuration && outTime) {
    const start = new Date(`${date}T${inTime}`);
    const end = new Date(`${date}T${outTime}`);
    finalDuration = Math.round((end - start) / 60000);
  }

  const payAmount = computePay(finalDuration, hourlyRate);

  const newRecord = {
    id: uuidv4(),
    labourId,
    name,
    date,
    inTime,
    outTime: outTime || null,
    durationMinutes: finalDuration,
    hourlyRate,
    payAmount,
  };

  const records = await readJson(ATTENDANCE_FILE);
  records.push(newRecord);
  await writeJson(ATTENDANCE_FILE, records);

  res.status(201).json(newRecord);
});

// Delete Attendance Record (admin only)
app.delete(
  "/api/attendance/:id",
  authMiddleware,
  adminOnly,
  async (req, res) => {
    try {
      const { id } = req.params;
      const records = await readJson(ATTENDANCE_FILE);

      const filtered = records.filter((r) => r.id !== id);

      if (filtered.length === records.length) {
        return res.status(404).json({ error: "Attendance record not found" });
      }

      await writeJson(ATTENDANCE_FILE, filtered);
      res.json({ success: true });
    } catch (err) {
      console.error("Error deleting attendance record:", err);
      res.status(500).json({ error: "Failed to delete attendance record" });
    }
  }
);

// Camera Check-In (used by Python, no auth)
app.post("/api/attendance/checkin", async (req, res) => {
  const { labourId, name, date, inTime } = req.body;
  if (!labourId || !name || !date || !inTime)
    return res.status(400).json({ error: "Missing required fields" });

  const labour = await getLabourById(labourId);
  const hourlyRate = labour ? labour.hourlyRate : null;

  const newRecord = {
    id: uuidv4(),
    labourId,
    name,
    date,
    inTime,
    outTime: null,
    durationMinutes: null,
    hourlyRate,
    payAmount: null,
  };

  const records = await readJson(ATTENDANCE_FILE);
  records.push(newRecord);
  await writeJson(ATTENDANCE_FILE, records);

  res.status(201).json(newRecord);
});

// Camera Checkout (used by Python, no auth)
app.post("/api/attendance/checkout", async (req, res) => {
  const { labourId, date, outTime } = req.body;
  if (!labourId || !date || !outTime)
    return res.status(400).json({ error: "Missing required fields" });

  const records = await readJson(ATTENDANCE_FILE);

  const reverseIndex = [...records]
    .reverse()
    .findIndex(
      (r) =>
        r.labourId === labourId &&
        r.date === date &&
        (r.outTime === null || r.outTime === undefined)
    );

  if (reverseIndex === -1)
    return res.status(404).json({ error: "No check-in found" });

  const realIndex = records.length - 1 - reverseIndex;
  const record = records[realIndex];

  const start = new Date(`${record.date}T${record.inTime}`);
  const end = new Date(`${date}T${outTime}`);
  const durationMinutes = Math.round((end - start) / 60000);

  const labour = await getLabourById(record.labourId);
  const hourlyRate = labour ? labour.hourlyRate : null;

  record.outTime = outTime;
  record.durationMinutes = durationMinutes;
  record.hourlyRate = hourlyRate;
  record.payAmount = computePay(durationMinutes, hourlyRate);

  records[realIndex] = record;
  await writeJson(ATTENDANCE_FILE, records);

  res.json(record);
});

// ===================== AI ASSISTANT PIPELINE =====================

/**
 * Gathers all relevant data for a worker to provide context to the LLM.
 */
async function getWorkerContext(labourId) {
  const labour = await getLabourById(labourId);
  if (!labour) return "Worker not found in database.";

  const attendance = await readJson(ATTENDANCE_FILE);
  const workerRecords = attendance.filter(r => r.labourId === labourId);
  
  const today = new Date().toISOString().split('T')[0];
  const todayRecord = workerRecords.find(r => r.date === today);
  
  // Seven calendar dates ending today, consistent with the UTC date above.
  const firstDay = new Date(today);
  firstDay.setUTCDate(firstDay.getUTCDate() - 6);
  const startDate = firstDay.toISOString().slice(0, 10);
  const weekRecords = workerRecords.filter(r => r.date >= startDate && r.date <= today);

  const weeklyEarnings = weekRecords.reduce((sum, r) => sum + (r.payAmount || 0), 0);
  const weeklyHours = weekRecords.reduce((sum, r) => sum + (r.durationMinutes || 0), 0) / 60;

  const todayContext = todayRecord ? {
    isPresent: true,
    checkIn: todayRecord.inTime,
    checkOut: todayRecord.outTime || "Abhi kaam par hain (Still working)",
    hours: todayRecord.durationMinutes ? (todayRecord.durationMinutes / 60).toFixed(1) : "Abhi calculate nahi hua",
    earned: todayRecord.payAmount || 0
  } : {
    isPresent: false,
    status: "Aaj aapki haazri nahi lagi hai (Not present today)"
  };

  return {
    profile: {
      name: labour.name,
      skill: labour.skill,
      hourlyRate: labour.hourlyRate
    },
    today: todayContext,
    thisWeek: {
      totalEarnings: weeklyEarnings,
      totalHours: weeklyHours.toFixed(1),
      daysWorked: new Set(weekRecords.map(r => r.date)).size
    },
    announcements: "Site safety meeting tomorrow at 8:00 AM. Please wear your helmet at all times."
  };
}

const workerLocks = new Set(); // To prevent overlapping AI requests for the same worker

// AI Assistant Chat Endpoint
app.post("/api/assistant/chat", authMiddleware, async (req, res) => {
  const { question } = req.body;
  const phoneNumber = req.body.phoneNumber || "web";

  if (workerLocks.has(phoneNumber)) {
    console.log(`[AI] Request already in progress for ${phoneNumber}. Ignoring.`);
    return res.status(429).json({ answer: "System processing pichla request, kripya thoda wait karein." });
  }

  workerLocks.add(phoneNumber);
  const labourId = req.user.labourId;
  const role = req.user.role;

  if (!question) return res.status(400).json({ error: "Question is required" });

  try {
    let currentLabourId = labourId;
    let currentRole = role;

    if (req.body.isWhatsApp && req.body.phoneNumber) {
      const labours = await readJson(LABOURS_FILE);
      const incomingPhone = String(req.body.phoneNumber).slice(-10);
      const matched = labours.find(l => String(l.phoneNumber || "").slice(-10) === incomingPhone);
      if (matched) {
        currentLabourId = matched.labourId;
        currentRole = "worker";
        req.user.name = matched.name;
        console.log(`[AI Debug] Identified WhatsApp worker: ${matched.name}`);
      }
    }

    let context = {};
    if (currentRole === "worker" && currentLabourId) {
      context = await getWorkerContext(currentLabourId);
    }

    // --- AI PIPELINE: DIRECT OLLAMA (Local LLM) ---
    try {
      console.log(`[AI] Using Gemma 2 for ${req.user.name || "Worker"}...`);
      const ollamaRes = await axios.post("http://127.0.0.1:11434/api/generate", {
        model: "gemma2:2b",
        prompt: `You are 'BuildEx Saathi', a friendly AI for Indian construction workers.
        User: ${req.user.name || "Worker"}
        
        Data: ${JSON.stringify(context)}
        
        Rules:
        1. Answer the question using the Data.
        2. Use very simple Hinglish (Hindi + English).
        3. Be polite. Use "Aap".
        4. Keep it very short (1-2 sentences).
        
        Question: ${question}
        
        Response:`,
        stream: false,
        options: {
          num_predict: 60, // Super fast
          temperature: 0.4 // More direct
        },
        timeout: 30000
      });

      const finalAnswer = ollamaRes.data.response;
      res.json({ answer: finalAnswer || "Maaf kijiye, system connect nahi ho paa raha." });

    } catch (err) {
      console.error("[AI] Ollama Path failed:", err.message);
      res.status(503).json({ 
        answer: "AI Assistant (Ollama) is offline.",
        error: "ollama_offline" 
      });
    }
  } catch (error) {
    console.error("[AI Assistant Error]:", error.message);
    
    const status = error.code === 'ECONNREFUSED' ? 503 : 500;
    const msg = error.code === 'ECONNREFUSED' ? "AI Assistant (Ollama) is offline." : "AI Assistant encountered an error.";
    
    res.status(status).json({ answer: `Maaf kijiye, ${msg}` });
  } finally {
    workerLocks.delete(phoneNumber);
  }
});

let pythonProcess = null;
const START_PYTHON_DAEMON = (process.env.START_PYTHON_DAEMON || "true").toLowerCase() !== "false";

// ===================== START SERVER =====================
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);

  if (!START_PYTHON_DAEMON) {
    console.log("[Node] START_PYTHON_DAEMON=false, skipping Python Face Daemon startup.");
    return;
  }

  // Start the Python Daemon
  const pythonScript = path.join(__dirname, "..", "python-face", "server.py");
  const cwd = path.join(__dirname, "..", "python-face");

  console.log("[Node] Booting up Python Face Recognition Daemon on port 5001...");
  pythonProcess = exec(`python "${pythonScript}"`, { cwd, env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } });

  pythonProcess.on("error", (err) => {
    console.error(`[Python ERROR]: Failed to start daemon: ${err.message}`);
  });

  pythonProcess.stdout.on('data', (data) => {
      console.log(`[Python]: ${data.trim()}`);
  });

  pythonProcess.stderr.on('data', (data) => {
      console.error(`[Python ERROR]: ${data.trim()}`);
  });
});

// Clean up Python process on exit
process.on('SIGINT', () => {
    if (pythonProcess) pythonProcess.kill();
    process.exit();
});
process.on('SIGTERM', () => {
    if (pythonProcess) pythonProcess.kill();
    process.exit();
});
