# Agent Guidelines & Strict Rules

## Mandatory Rules for All AI Agents

### 1. NO Browser Native Alerts (`alert()`, `confirm()`, `prompt()`)
Under no circumstances should `window.alert()`, `window.confirm()`, or `window.prompt()` be introduced.
All user notifications and confirmation interactions must use:
- `window.showToast(message, type)` for toasts.
- `window.showConfirmDialog({ title, message, confirmText, cancelText, type })` for async confirmations.
- `window.showAlertDialog({ title, message, buttonText, type })` for alert dialogs.

### 2. Strict English UI
All user-facing interface text in views, templates, CSS, and JS must be written in professional English.

### 3. Server Architecture
- Multi-Account WhatsApp (5 slots max) with Baileys v7.
- Embedded MongoDB or MongoDB URI.
- Port 4000.

### 4. MongoDB-First WhatsApp Session Storage (Strict Requirement)
- Every WhatsApp session (`creds.json` and all Baileys Signal keys) **MUST** be stored in MongoDB (`WhatsAppAuthState` collection) via `src/services/whatsapp/mongoAuthState.js` (`useMongoAuthState`).
- Never revert to local disk-only `useMultiFileAuthState` — Render/cloud filesystems are ephemeral and wipe local files on restart/redeploy.
- Disconnecting/reconnecting explicitly purges old session keys from MongoDB (`clearMongoSession`) before opening a fresh session.
