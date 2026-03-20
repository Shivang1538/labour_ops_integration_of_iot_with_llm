const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const P = require("pino");
const qrcode = require("qrcode-terminal");
const axios = require("axios");
const express = require("express");
const path = require("path");
const fs = require("fs");
const FormData = require("form-data");
require('dotenv').config(); // Load environment variables

const app = express();
app.use(express.json());

// Bot's own WhatsApp number (used for pairing + self-test mapping)
const BOT_NUMBER = String(process.env.BOT_NUMBER || "916388055157").replace(/\D/g, "");

// Backend API URL (Internal communication) - FIXED to use env vars
const BACKEND_URL = process.env.BACKEND_URL || "http://127.0.0.1:5000";

// Optional: route AI via n8n instead of direct backend
const BOT_MODE = (process.env.BOT_MODE || "n8n").toLowerCase(); // "direct" | "n8n"
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || "http://127.0.0.1:5678/webhook/buildex-whatsapp";
const N8N_TIMEOUT_MS = Number(process.env.N8N_TIMEOUT_MS || 90000);
const N8N_FALLBACK_DIRECT = (process.env.N8N_FALLBACK_DIRECT || "false").toLowerCase() === "true";
const BAD_N8N_REPLY_RE =
    /\$node\[|Understanding the Code|This is a great start|Improved Code|```|how to improve your response/i;
const BOT_SECRET = process.env.BOT_SECRET || "fallback-bot-secret-change-immediately"; // FIXED: from env
const AUTH_DIR = path.join(__dirname, "auth_info_baileys");
const TEMP_AUDIO_DIR = path.join(__dirname, "temp_audio");
const SYSTEM_BUSY_REPLY = "माफ़ कीजिए, अभी सिस्टम व्यस्त है। थोड़ी देर बाद कोशिश करें।\nMaaf kijiye, abhi system busy hai. Thodi der baad try karein.";
const BOT_NAME = "BuildEx सहायक"; // Bot name shown to workers
const OLLAMA_API = process.env.OLLAMA_API || "http://127.0.0.1:11434"; // Local Ollama instance - FIXED to use env vars

let socket = null;
const recentSentMessageIds = new Set(); // Prevent infinite loops during self-testing (same-number mode)
const recentSentMessageTexts = new Map(); // text -> timestamp
const recentInboundFingerprints = new Map(); // message fingerprint -> timestamp
let reconnectAttempts = 0;
let reconnectTimer = null;
let isStarting = false;
let pairingRequested = false;
let sessionSeq = 0;
let activeSessionSeq = 0;
let stableOpenTimer = null;

function rememberOwnMessageId(messageId) {
    if (!messageId) return;
    recentSentMessageIds.add(messageId);
    if (recentSentMessageIds.size > 40) {
        const first = recentSentMessageIds.values().next().value;
        recentSentMessageIds.delete(first);
    }
}

function rememberOwnMessageText(text) {
    const safeText = String(text || "").trim();
    if (!safeText) return;
    recentSentMessageTexts.set(safeText, Date.now());

    // Keep memory small and fresh
    if (recentSentMessageTexts.size > 50) {
        const oldestKey = recentSentMessageTexts.keys().next().value;
        recentSentMessageTexts.delete(oldestKey);
    }
}

function wasRecentlySentByBot(text, maxAgeMs = 120000) {
    const safeText = String(text || "").trim();
    if (!safeText) return false;
    const ts = recentSentMessageTexts.get(safeText);
    if (!ts) return false;
    if (Date.now() - ts > maxAgeMs) {
        recentSentMessageTexts.delete(safeText);
        return false;
    }
    return true;
}

function isDuplicateInbound(phone, text, isFromMe, maxAgeMs = 12000) {
    const normalized = String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!normalized) return false;
    const key = `${isFromMe ? "me" : "peer"}:${phone}:${normalized}`;
    const now = Date.now();
    const seenAt = recentInboundFingerprints.get(key);
    recentInboundFingerprints.set(key, now);

    // Cleanup old fingerprints
    for (const [k, ts] of recentInboundFingerprints) {
        if (now - ts > 60000) recentInboundFingerprints.delete(k);
    }

    if (!seenAt) return false;
    return now - seenAt <= maxAgeMs;
}

async function fetchWorkerContextByPhone(phoneNumber) {
    try {
        const res = await axios.get(
            `${BACKEND_URL}/api/public/worker-context-by-phone/${phoneNumber}?secret=${BOT_SECRET}`,
            { timeout: 10000 }
        );
        return res?.data?.context || null;
    } catch (_err) {
        return null;
    }
}

// Voice transcription using local Ollama Whisper
async function transcribeAudioWithOllama(audioPath) {
    try {
        console.log(`[Bot] Transcribing audio from ${audioPath} using Ollama Whisper...`);
        
        // Read audio file as base64
        const audioData = fs.readFileSync(audioPath);
        const base64Audio = audioData.toString("base64");
        
        // Call Ollama local Whisper API
        const response = await axios.post(
            `${OLLAMA_API}/api/generate`,
            {
                model: "whisper",
                prompt: base64Audio,
                stream: false,
            },
            { timeout: 60000 }
        );
        
        const transcribedText = response.data?.response || "";
        if (transcribedText.trim()) {
            console.log(`[Bot] Transcribed: "${transcribedText}"`);
            return transcribedText.trim();
        }
        return null;
    } catch (error) {
        console.error(`[Bot] Audio transcription failed: ${error.message}`);
        return null;
    }
}

// Download and process audio from WhatsApp message
async function processAudioMessage(sock, message, phoneNumber) {
    try {
        // Ensure temp directory exists
        if (!fs.existsSync(TEMP_AUDIO_DIR)) {
            fs.mkdirSync(TEMP_AUDIO_DIR, { recursive: true });
        }
        
        console.log(`[Bot] Processing audio message from ${phoneNumber}`);
        const audioPath = await sock.downloadAndSaveMediaMessage(message, {
            reuploadMedia: false,
        });
        
        if (!audioPath) {
            console.error("[Bot] Failed to download audio");
            return null;
        }
        
        // Transcribe audio
        const transcribedText = await transcribeAudioWithOllama(audioPath);
        
        // Cleanup temp file
        try {
            fs.unlinkSync(audioPath);
        } catch (_) {}
        
        return transcribedText;
    } catch (error) {
        console.error(`[Bot] Audio processing failed: ${error.message}`);
        return null;
    }
}

function buildAttendanceReply(name, context) {
    const safeName = String(name || "Worker");
    const today = context?.today || {};
    if (today.isPresent === true) {
        const hoursHi = today.hours && today.hours !== "N/A" ? ` आज ${today.hours} घंटे का रिकॉर्ड है।` : "";
        const hoursRo = today.hours && today.hours !== "N/A" ? ` Aaj ${today.hours} ghante ka record hai.` : "";
        return `${safeName} जी, आज आपकी हाज़िरी लग चुकी है।${hoursHi}\n${safeName} ji, aaj aapki haazri lag chuki hai.${hoursRo}`;
    }
    if (today.isPresent === false) {
        return `${safeName} जी, आज अभी हाज़िरी रिकॉर्ड नहीं हुई है। अगर साइट पर हैं तो सुपरवाइज़र से चेक करवा लीजिए।\n${safeName} ji, aaj abhi haazri record nahi hui hai. Agar site par hain to supervisor se check karwa lijiye.`;
    }
    return `${safeName} जी, आज की हाज़िरी का डेटा अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद कोशिश करें।\n${safeName} ji, aaj ki haazri ka data abhi available nahi hai. Kripya thodi der baad try karein.`;
}

function buildSalaryReply(name, context) {
    const safeName = String(name || "Worker");
    const week = context?.thisWeek || {};
    const earning = week.totalEarnings ?? null;
    const hours = week.totalHours ?? null;
    const days = week.daysWorked ?? null;
    if (earning === null && hours === null && days === null) {
        return `${safeName} जी, इस हफ्ते की कमाई की जानकारी अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद कोशिश करें।\n${safeName} ji, is hafte ki kamai ki details abhi available nahi hai. Kripya thodi der baad try karein.`;
    }
    const earningPart = earning !== null ? `Rs ${earning}` : "N/A";
    const hoursPart = hours !== null ? `${hours}` : "N/A";
    const daysPart = days !== null ? `${days}` : "N/A";
    return `${safeName} जी, इस हफ्ते आपकी कमाई ${earningPart} है। घंटे ${hoursPart}, काम के दिन ${daysPart}।\n${safeName} ji, is hafte aapki kamai ${earningPart} hai. Hours ${hoursPart}, days worked ${daysPart}.`;
}

app.post("/send-message", async (req, res) => {
    const { phone, message } = req.body;
    console.log(`[Bot API] Request to send message to ${phone}`);

    if (!socket || !phone || !message) {
        return res.status(400).json({ error: "Missing data or socket not ready" });
    }

    try {
        const jid = `${phone}@s.whatsapp.net`;
        const sent = await socket.sendMessage(jid, { text: message });
        rememberOwnMessageId(sent?.key?.id);
        rememberOwnMessageText(message);
        return res.json({ success: true });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

app.listen(5002, () => console.log("WhatsApp API Server running on port 5002"));

function scheduleReconnect(sourceLabel, delayOverrideMs = null) {
    reconnectAttempts += 1;
    const delayMs = typeof delayOverrideMs === "number"
        ? delayOverrideMs
        : Math.min(15000, reconnectAttempts * 2000);

    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
        startBot().catch((err) => {
            console.error(`[Bot] Reconnect from ${sourceLabel} failed:`, err.message);
        });
    }, delayMs);

    console.log(`[Bot] Reconnecting in ${delayMs}ms (attempt ${reconnectAttempts}, source=${sourceLabel})`);
}

function closeSocketSafe(sock, label) {
    try {
        sock?.ev?.removeAllListeners?.();
    } catch (_err) {
        // ignore
    }
    try {
        sock?.ws?.close?.();
    } catch (_err) {
        // ignore
    }
    if (label) {
        console.log(`[Bot] Closed previous socket (${label}).`);
    }
}

function resetAuthState() {
    try {
        if (fs.existsSync(AUTH_DIR)) {
            fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        }
        console.log("[Bot] Cleared stale auth state. Fresh QR/pairing is required.");
    } catch (err) {
        console.error("[Bot] Failed to clear auth state:", err.message);
    }
}

async function startBot() {
    if (isStarting) return;
    isStarting = true;
    const sessionId = ++sessionSeq;
    activeSessionSeq = sessionId;

    try {
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        if (stableOpenTimer) {
            clearTimeout(stableOpenTimer);
            stableOpenTimer = null;
        }
        if (socket) {
            closeSocketSafe(socket, "before-new-start");
            socket = null;
        }

        const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
        const { version } = await fetchLatestBaileysVersion();

        const sock = makeWASocket({
            version,
            auth: state,
            logger: P({ level: "silent" }),
            browser: ["Windows", "Chrome", "11.0.0"],
        });

        socket = sock; // Assign for proactive API

        // Pairing code option (only if not already logged in)
        if (!sock.authState.creds.registered && !state.creds?.me && !pairingRequested) {
            console.log("\n--- OPTION 2: LOGIN WITH PHONE NUMBER ---");
            console.log("If QR scan is not working, you can use a pairing code.");
            pairingRequested = true;

            setTimeout(async () => {
                try {
                    if (sessionId !== activeSessionSeq) return;
                    if (!sock.authState.creds.registered) {
                        const code = await sock.requestPairingCode(BOT_NUMBER);
                        console.log("\n******************************************");
                        console.log(`YOUR WHATSAPP PAIRING CODE: ${code}`);
                        console.log("******************************************\n");
                    }
                } catch (_err) {
                    // Keep quiet to avoid noisy reconnect loops
                }
            }, 5000);
        }

        sock.ev.on("creds.update", saveCreds);

        sock.ev.on("connection.update", (update) => {
            if (sessionId !== activeSessionSeq) return;
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                console.log("\n--- BUILDEXBOT: SCAN THIS QR CODE WITH WHATSAPP ---\n");
                qrcode.generate(qr, { small: true });
                console.log("1. Open WhatsApp on your phone");
                console.log("2. Go to Settings > Linked Devices");
                console.log("3. Tap on 'Link a Device' and scan the code above\n");
            }

            if (connection === "close") {
                const statusCode = (lastDisconnect?.error instanceof Boom)
                    ? lastDisconnect.error.output?.statusCode
                    : lastDisconnect?.error?.output?.statusCode;
                const reason = lastDisconnect?.error?.message || "unknown";
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

                console.log(
                    `[Bot] Connection closed. statusCode=${statusCode || "n/a"}, reason=${reason}, reconnect=${shouldReconnect}`
                );

                socket = null;

                if (shouldReconnect) {
                    if (statusCode === 440) {
                        const conflictDelay = Math.min(60000, 10000 + reconnectAttempts * 5000);
                        scheduleReconnect("connection-conflict-440", conflictDelay);
                    } else if (statusCode === 515) {
                        const restartDelay = Math.min(30000, 5000 + reconnectAttempts * 2000);
                        scheduleReconnect("connection-restart-515", restartDelay);
                    } else {
                        scheduleReconnect("connection-close");
                    }
                } else {
                    console.log("[Bot] Logged out from WhatsApp. Re-pairing is required.");
                    pairingRequested = false;
                    reconnectAttempts = 0;
                    resetAuthState();
                    setTimeout(() => {
                        startBot().catch((err) => console.error("[Bot] Restart after logout failed:", err.message));
                    }, 1500);
                }
            } else if (connection === "open") {
                if (stableOpenTimer) clearTimeout(stableOpenTimer);
                stableOpenTimer = setTimeout(async () => {
                    if (sessionId !== activeSessionSeq) return;
                    reconnectAttempts = 0;
                    console.log("[Bot] Connection stabilized.");
                    
                    // Update bot profile name to show as AI Assistant instead of phone number
                    try {
                        const botJid = `${BOT_NUMBER}@s.whatsapp.net`;
                        await sock.updateProfileName(BOT_NAME);
                        console.log(`[Bot] Updated profile name to: ${BOT_NAME}`);
                    } catch (err) {
                        console.error(`[Bot] Failed to update profile name: ${err.message}`);
                    }
                }, 12000);
                pairingRequested = false;
                console.log("BuildEx WhatsApp Bot is Online! ✅");
            }
        });

        sock.ev.on("messages.upsert", async (m) => {
            if (sessionId !== activeSessionSeq) return;
            const msg = m.messages[0];
            if (!msg?.message || msg.key.remoteJid === "status@broadcast") return;

            const from = msg.key.remoteJid;
            if (from.endsWith("@g.us")) return;

            // Extract text from message or audio
            let text = (msg.message.conversation || msg.message.extendedTextMessage?.text || "").trim();
            
            // Handle audio messages (voice notes)
            if (!text && msg.message.audioMessage) {
                const phoneNumber = from.split("@")[0];
                text = await processAudioMessage(sock, msg.message.audioMessage, phoneNumber);
                if (!text) {
                    await sock.sendMessage(from, {
                        text: "माफ़ कीजिए, आपकी वॉइस समझ नहीं आई। कृपया फिर से कोशिश करें या टेक्स्ट में लिखें।\nMaaf kijiye, aapki voice samjh nahi ayi. Kripya phir se koshish karein ya text mein likhen.",
                    });
                    return;
                }
            }
            
            if (!text) return;

            let phoneNumber = from.split("@")[0];
            const isFromMe = msg.key.fromMe;

            // For self-testing, use real phone number for backend lookup.
            if (isFromMe) {
                phoneNumber = BOT_NUMBER;
            }

            // CRITICAL FIX: Ensure we always reply to the actual sender, not the bot's own number
            // If message came from a valid number, make sure we reply to THAT number, not ourselves
            let targetJid = from;
            if (!isFromMe && phoneNumber && phoneNumber !== BOT_NUMBER) {
                // Incoming message from worker: explicitly set target to worker's personal JID
                targetJid = `${phoneNumber}@s.whatsapp.net`;
            } else if (isFromMe) {
                // Self-message (testing): reply to ourselves
                targetJid = `${phoneNumber}@s.whatsapp.net`;
            }
            // For other cases (groups, etc), use the original from

            // WhatsApp can emit duplicate self events (LID + regular JID) very close together.
            if (isDuplicateInbound(phoneNumber, text, isFromMe)) {
                console.log("[Bot] Duplicate inbound event ignored.");
                return;
            }

            console.log(`[Bot] Message received from: ${phoneNumber} (Me: ${isFromMe}), text: "${text}"`);
            console.log(`[Bot] Original remoteJid: ${from}, Target Reply JID: ${targetJid}`);

            try {
                let userCheck = await axios
                    .get(`${BACKEND_URL}/api/public/labour-by-phone/${phoneNumber}`)
                    .catch(() => ({ data: { exists: false } }));

                if (!userCheck.data.exists && phoneNumber.startsWith("91")) {
                    const noPrefix = phoneNumber.slice(2);
                    userCheck = await axios
                        .get(`${BACKEND_URL}/api/public/labour-by-phone/${noPrefix}`)
                        .catch(() => ({ data: { exists: false } }));
                }

                // Bypass registration check for self-message in test mode
                if (!userCheck.data.exists && isFromMe) {
                    console.log("[Bot] Self-message from unregistered bot number. Using tester identity.");
                    userCheck.data = { exists: true, labour: { name: "Bot Tester", labourId: "TEST_BOT" } };
                }

                // Strict mode: unregistered numbers are ignored
                if (!userCheck.data.exists) {
                    console.log(`[Bot] Unregistered number (${phoneNumber}), ignoring.`);
                    return;
                }

                const labour = userCheck.data.labour;
                const name = labour.name;

                // Same-number testing guard: ignore only bot-generated outgoing messages
                if (isFromMe && msg.key?.id && recentSentMessageIds.has(msg.key.id)) {
                    recentSentMessageIds.delete(msg.key.id);
                    console.log("[Bot] Loop guard: Ignoring bot-generated outgoing message.");
                    return;
                }
                if (
                    isFromMe &&
                    (
                        wasRecentlySentByBot(text) ||
                        text === SYSTEM_BUSY_REPLY ||
                        text === "System offline" ||
                        text.includes("registration BuildEx system mein ho gaya hai")
                    )
                ) {
                    console.log("[Bot] Loop guard: Ignoring bot-generated outgoing text.");
                    return;
                }

                if (isFromMe) {
                    console.log(`[Bot] User manually messaging self (or bot just replied). Processing: "${text}"`);
                }

                let query = text.toLowerCase();
                let intent = "custom";

                const reply = async (txt) => {
                    const safeText = String(txt || "").trim() || SYSTEM_BUSY_REPLY;
                    const sent = await sock.sendMessage(targetJid, { text: safeText });
                    rememberOwnMessageId(sent?.key?.id);
                    rememberOwnMessageText(safeText);
                    console.log(`[Bot] Sent reply to ${targetJid}: "${safeText.substring(0, 30)}..."`);
                };

                // Primary menu and guidance in bilingual format (Hindi + Roman)
                if (["hi", "hello", "namaste", "menu", "ohey", "hey"].includes(query)) {
                    const welcomeMsg =
                        `नमस्ते ${name}! 🙏\nBuildEx साथी में आपका स्वागत है।\n\n` +
                        "कृपया विकल्प चुनें:\n" +
                        "1. हाज़िरी (Attendance) देखने के लिए\n" +
                        "2. पैसा/पगार (Salary) देखने के लिए\n" +
                        "3. कोई और सवाल पूछने के लिए\n\n" +
                        `Namaste ${name}! 🙏\nBuildEx Saathi mein aapka swagat hai.\n\n` +
                        "Type karein:\n" +
                        "1. Haazri (Attendance) check karne ke liye\n" +
                        "2. Paisa (Salary) check karne ke liye\n" +
                        "3. Kuch aur poochne ke liye";
                    await reply(welcomeMsg);
                    return;
                }

                if (query === "3") {
                    const guideMsg =
                        `ठीक है ${name}, आप अपना कोई भी सवाल लिखकर भेज सकते हैं।\n\n` +
                        'जैसे:\n- "कल मेरी हाज़िरी लगी थी?"\n- "मेरा पिछला महीना का कितना बाकी है?"\n- "मेरा अगला छुट्टी कब है?"\n\n' +
                        `Theek hai ${name}, aap apna koi bhi sawal likh kar bhej sakte hain.\n\n` +
                        'Jaise:\n- "Kal meri haazri lagi thi?"\n- "Mera pichla mahina ka kitna baki hai?"\n- "Mera agla chutti kab hai?"';
                    await reply(guideMsg);
                    return;
                }

                if (false && ["hi", "hello", "namaste", "menu", "ohey", "hey"].includes(query)) {
                    const welcomeMsg =
                        `Namaste ${name}! 🙏\nBuildEx Saathi mein aapka swagat hai.\n\n` +
                        "Type karein:\n" +
                        "1. Haazri (Attendance) check karne ke liye\n" +
                        "2. Paisa (Salary) check karne ke liye\n" +
                        "3. Kuch aur poochne ke liye (Write your question)";
                    await reply(welcomeMsg);
                    return;
                }

                if (
                    query === "1" ||
                    query.includes("haazri") ||
                    query.includes("attendance") ||
                    query.includes("hazri") ||
                    query.includes("hajri")
                ) {
                    intent = "attendance";
                    query = "Meri aaj ki haazri status kya hai?";
                } else if (
                    query === "2" ||
                    query.includes("paisa") ||
                    query.includes("salary") ||
                    query.includes("kamai") ||
                    query.includes("pagar")
                ) {
                    intent = "salary";
                    query = "Maine is hafte kitna paisa kamaya?";
                } else if (false && query === "3") {
                    const guideMsg =
                        `Theek hai ${name}, aap apna koi bhi sawal likh kar bhej sakte hain.\n\n` +
                        'Jaise ki:\n- "Kal meri haazri lagi thi?"\n- "Mera pichla mahina ka kitna baki hai?"\n- "Mera agla chutti kab hai?"';
                    await reply(guideMsg);
                    return;
                }

                // Make menu-based replies deterministic and clean during testing.
                if (intent === "attendance" || intent === "salary") {
                    const context = await fetchWorkerContextByPhone(phoneNumber);
                    if (context) {
                        const quickReply = intent === "attendance"
                            ? buildAttendanceReply(name, context)
                            : buildSalaryReply(name, context);
                        await reply(quickReply);
                        return;
                    }
                }

                await sock.sendPresenceUpdate("composing", targetJid);
                console.log(`[Bot] Forwarding to AI for ${phoneNumber}...`);

                let answer = "";
                try {
                    if (BOT_MODE === "n8n") {
                        const response = await axios.post(
                            N8N_WEBHOOK_URL,
                            {
                                question: query,
                                isWhatsApp: true,
                                phoneNumber,
                                name,
                            },
                            { timeout: N8N_TIMEOUT_MS }
                        );
                        answer = response.data && response.data.answer;
                        const normalized = String(answer || "").trim();
                        if (!normalized || normalized.toLowerCase() === "system offline") {
                            throw new Error("n8n returned empty/offline answer");
                        }
                        if (BAD_N8N_REPLY_RE.test(normalized)) {
                            throw new Error("n8n returned malformed/meta answer");
                        }
                        answer = normalized;
                        console.log("[Bot] n8n AI Success!");
                    } else {
                        const response = await axios.post(
                            `${BACKEND_URL}/api/assistant/chat`,
                            {
                                question: query,
                                isWhatsApp: true,
                                phoneNumber,
                            },
                            {
                                headers: { "x-secret-key": BOT_SECRET },
                                timeout: 45000,
                            }
                        );
                        answer = response.data.answer;
                        console.log("[Bot] Direct AI Success!");
                    }
                } catch (err) {
                    console.error(`[Bot Error] AI request failed (${BOT_MODE}): ${err.message}`);
                    if (BOT_MODE === "n8n" && N8N_FALLBACK_DIRECT) {
                        try {
                            const response = await axios.post(
                                `${BACKEND_URL}/api/assistant/chat`,
                                {
                                    question: query,
                                    isWhatsApp: true,
                                    phoneNumber,
                                },
                                {
                                    headers: { "x-secret-key": BOT_SECRET },
                                    timeout: 45000,
                                }
                            );
                            answer = response.data.answer;
                            console.log("[Bot] Fallback direct AI Success!");
                        } catch (fallbackErr) {
                            console.error(`[Bot Error] Fallback direct AI failed: ${fallbackErr.message}`);
                            answer = SYSTEM_BUSY_REPLY;
                        }
                    } else {
                        answer = SYSTEM_BUSY_REPLY;
                    }
                }

                await sock.sendPresenceUpdate("paused", targetJid);
                await reply(answer);
            } catch (error) {
                console.error("[Bot Error]:", error.message);
                if (!isFromMe) {
                    await sock.sendMessage(from, {
                        text: "System mein thodi dikkat hai, kripya thodi der baad message karein.",
                    });
                }
            }
        });
    } catch (err) {
        console.error("[Bot] Startup failed:", err.message);
        scheduleReconnect("startup-error");
    } finally {
        isStarting = false;
    }
}

// Start the bot
startBot().catch((err) => {
    isStarting = false;
    console.error("[Bot] Fatal startup error:", err.message);
});