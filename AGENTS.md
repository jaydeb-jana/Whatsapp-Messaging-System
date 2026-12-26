# Agent Guidelines & Strict Rules

## Mandatory Rules for All AI Agents

### 1. NO Browser Native Alerts (`alert()`, `confirm()`, `prompt()`)
Under no circumstances should `window.alert()`, `window.confirm()`, or `window.prompt()` be introduced.
All user notifications and confirmation interactions must use:
- `window.showToast(message, type)` for toasts.
- `window.showConfirmDialog({ title, message, confirmText, cancelText, type })` for async confirmations.
- `window.showAlertDialog({ title, message, buttonText, type })` for alert dialogs.

### 2. Strict English UI & Pointer Cursor on All Clickable Elements
- All user-facing interface text in views, templates, CSS, and JS must be written in professional English.
- Every clickable/interactive element (`a`, `button`, `[role="button"]`, `[onclick]`, `select`, cards, tabs, switches, checkboxes) **MUST** show `cursor: pointer` on hover (and `cursor: not-allowed` when disabled).

### 3. Server & Client Architecture
- **Main API Server & Dashboard (`server.js`):** Node.js, Express, EJS, Vanilla JS/CSS, Socket.IO, Baileys v7, Mongoose/MongoDB on **Port 4000**.
- **Standalone Headless API Client Console (`index.js`):** Zero-dependency client console on **Port 5000** (`node index.js`) powered 100% by the REST API.
- **Multi-Account WhatsApp:** Dynamic unlimited slots with hardware-calculated **advisory safe limit** (display-only, never a hard block).
- **No Mobile Chat Sync:** `syncFullHistory: false` and `shouldSyncHistoryMessage: () => false`. Only messages sent via the API or web interface are stored and shown.

### 4. MongoDB-First WhatsApp Session & Settings Storage (Strict Requirement)
- Every WhatsApp session (`creds.json` and all Baileys Signal keys) **MUST** be stored in MongoDB (`WhatsAppAuthState` collection) via `src/services/whatsapp/mongoAuthState.js` (`useMongoAuthState`).
- Never revert to local disk-only `useMultiFileAuthState` — Render/cloud filesystems are ephemeral and wipe local files on restart/redeploy.
- Reconnect/disconnect explicitly purges old session keys from MongoDB (`clearMongoSession`) before opening a fresh session.
- Permanent account deletion (`DELETE /api/whatsapp/accounts/:sessionId` / `removeAccountSlot`) purges `WhatsAppAuthState`, `WhatsAppSession`, and the disk folder completely.
- On mobile remote logout (`401` / `DisconnectReason.loggedOut`), auth keys are purged immediately while keeping the slot card visible as **`Logged out`** with **Reconnect** and **Remove** options.
- Global settings (such as **Random Send ON/OFF**) are persisted in MongoDB (`AppSetting` collection via `src/services/settingsService.js`).

### 5. Security & Production Cleanliness
- Protected by 6-digit `APP_PIN` (default `123456` in `.env`); REST API accepts `x-api-pin`, `Authorization: Bearer <PIN>`, or `?pin=<PIN>`.
- Keep production database and codebase strictly free of demo/fake accounts or messages.
