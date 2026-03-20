# n8n workflow for BuildEx WhatsApp bot (Ollama Gemma 2B)

## What this does
- Receives WhatsApp messages from the bot via an n8n Webhook.
- Fetches worker context from the backend using the existing secure endpoint.
- Calls Ollama with `gemma2:2b` for a fast, short Hinglish reply.
- Returns `{ "answer": "..." }` back to the bot using `Respond to Webhook`.

## Import the workflow
1. Open n8n.
2. Import `buildex-whatsapp-ollama.json` from this folder.
3. Keep the webhook path as `buildex-whatsapp` or update the bot env to match.
4. Activate the workflow after import.

## Required services
- Backend running on `http://127.0.0.1:5000`
- Ollama running on `http://127.0.0.1:11434`

This workflow uses fixed localhost URLs by default:
- Backend: `http://127.0.0.1:5000`
- Ollama: `http://127.0.0.1:11434/api/generate`

If your n8n instance blocks env var access, keep these fixed URLs.

## Bot toggle (safe rollback)
The WhatsApp bot can switch between direct and n8n modes using env vars:
- `BOT_MODE=n8n` to use n8n
- `BOT_MODE=direct` to use current direct backend path
- `N8N_WEBHOOK_URL=http://127.0.0.1:5678/webhook/buildex-whatsapp`
- `N8N_FALLBACK_DIRECT=false` is the recommended test setting (prevents direct-AI 429 fallback loops)

This makes it safe to test and easy to go back instantly.

## Stability note (important)
If Ollama fails with GPU memory errors, run it in CPU mode for stable testing:

```powershell
$env:OLLAMA_LLM_LIBRARY='cpu'
ollama serve
```

Then in another terminal, warm it once:

```powershell
ollama run gemma2:2b "Namaste"
```
