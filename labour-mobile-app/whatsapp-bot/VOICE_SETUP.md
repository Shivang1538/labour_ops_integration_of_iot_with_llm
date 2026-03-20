# BuildEx WhatsApp Bot - Voice Assistant Setup Guide

## ✅ What's New

1. **Voice Message Support** - Workers can send voice messages/notes (in Hindi or English)
2. **Automatic Transcription** - Uses local Ollama Whisper (no API keys needed)
3. **Bot Identity** - Shows as "BuildEx सहायक" (BuildEx Assistant) instead of a phone number
4. **AI Responses** - Bot understands voice questions and responds with relevant information

---

## 🔧 Prerequisites

### 1. Install Ollama (Local Speech-to-Text)

**Download and install from:** https://ollama.ai

After installation, download the Whisper model:

```bash
ollama pull whisper
```

### 2. Start Ollama Service

```bash
ollama serve
```

This will start Ollama on `http://127.0.0.1:11434` (default port)

---

## 🚀 Running the Voice Bot

### Terminal 1: Start Backend Server
```bash
cd c:\Users\tiwar\Desktop\ai+llm+facedetection-complete\labour-mobile-app\backend
npm start
```

### Terminal 2: Start Ollama (for voice)
```bash
ollama serve
```

### Terminal 3: Start WhatsApp Bot
```bash
cd c:\Users\tiwar\Desktop\ai+llm+facedetection-complete\labour-mobile-app\whatsapp-bot
node index.js
```

### Terminal 4: (Optional) Start N8N Workflow
```bash
npx n8n@latest start --port 5678
```

---

## 📱 How Workers Use It

### Text Messages
1. Worker sends: "hi"
2. Bot responds with menu options
3. Worker selects option (1 for attendance, 2 for salary, etc.)
4. Bot provides information

### Voice Messages (NEW!)
1. Worker sends a **voice message** (long-press microphone button in WhatsApp)
2. Bot automatically **transcribes** the Hindi/English speech
3. Examples of voice questions:
   - "मेरी आज की हाज़िरी क्या है?" (What's my attendance today?)
   - "मैंने इस महीने कितना पैसा कमाया है?" (How much did I earn this month?)
   - "Mera next off kab hai?" (When is my next off?)
4. Bot responds in Hindi/Roman with the answer

---

## 🔍 Bot Profile Show

- Workers will see contact name as: **"BuildEx सहायक"** (BuildEx Assistant)
- NOT the bot's phone number
- They receive a warm greeting explaining the features

---

## 🛠️ Configuration

Edit `.env` file in whatsapp-bot directory to change:

```env
BOT_NUMBER=916388055157          # Your bot's WhatsApp number
BOT_MODE=n8n                      # Use 'n8n' or 'direct'
N8N_WEBHOOK_URL=...              # N8N webhook endpoint
OLLAMA_API=http://127.0.0.1:11434  # Local Ollama endpoint
```

---

## 🐛 Troubleshooting

### Issue: "Audio transcription failed"
- Check if Ollama is running: `ollama serve`
- Verify Whisper model: `ollama list` (should show whisper)
- Check port 11434 is accessible

### Issue: Bot not responding to voice messages
- Check logs for transcription output
- Ensure audio message was recorded in WhatsApp (not a file share)
- Test with short audio messages first (< 30 seconds)

### Issue: Whisper model download is slow
- First time download can take 5-10 minutes
- Keep Ollama running in background
- Model is ~3GB in size

---

## 📊 Supported Languages

- **Hindi** (Devanagari script)
- **English**
- **Roman Hindi** (Hinglish: मेरी/ meri)

---

## 🔐 Privacy

- All voice processing is **local** (uses your Ollama)
- No audio is sent to external APIs
- No API keys or subscriptions needed
- Worker data stays on your backend

---

## 📝 Testing

### Manual Test with Your Number (Before Other Numbers)

1. Register yourself as a worker in the app
2. Once bot is running, send a text message: "hi"
3. You should get a welcome menu
4. Send voice message with a question
5. Get back transcribed text in logs

Check terminal logs for:
```
[Bot] Audio message detected from 916388055157
[Bot] Transcribed audio: "..."
```

---

## 📞 Support

For issues:
1. Check terminal logs for error messages
2. Verify all services are running (Backend, Ollama, Bot, N8N)
3. Ensure ports are not blocked (5000, 5001, 5002, 5678, 11434)
4. Make sure worker number is registered in system first

---

**Happy Voice Chatting! 🎤✨**
