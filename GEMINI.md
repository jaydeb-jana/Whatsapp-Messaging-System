# Project Rules & Architecture Directives

## 1. Zero Browser Native Alerts / Dialogs (Strict Requirement)
- **NEVER** use browser-native dialogs: `window.alert()`, `window.confirm()`, or `window.prompt()`.
- Browser-native alert/confirm popups look unprofessional and break the clean UX.
- **Always** use custom code components:
  - For notifications & feedback: `window.showToast(message, 'success' | 'error' | 'info' | 'warn')`
  - For user confirmations: `await window.showConfirmDialog({ title, message, confirmText, cancelText, type })`
  - For custom single-button notices: `await window.showAlertDialog({ title, message, buttonText, type })`
- If new actions requiring user confirmation are added anywhere in the platform, they **MUST** be implemented using `window.showConfirmDialog` or custom HTML/CSS modal code.

## 2. English-Only Web Interface
- The entire web UI (labels, buttons, titles, instructions, cards, modals, placeholders, toasts, error messages) **must be in English only**.
- No Bengali text may appear in HTML templates or client scripts (except within sent/received WhatsApp message content where Unicode/Bengali messaging is fully supported).
- **Pointer Cursor Standard:** Every clickable link, button, tab, card, toggle, select, or element with `onclick` **MUST** display `cursor: pointer` (hand cursor) on hover, and `cursor: not-allowed` when disabled.

## 3. Technology Stack & Framework Boundaries
- Backend: Node.js, Express.js, Baileys (`@whiskeysockets/baileys`), MongoDB (Mongoose), Socket.IO.
- Frontend: Server-side rendered EJS templates + Vanilla JS (`public/js/`) + Vanilla CSS (`public/css/`).
- Standalone API Client Console: `index.js` (zero dependencies, HTTP server on port `5000`).
- **NO** React, Next.js, Vue, Angular, or frontend build toolchains.

## 4. Multi-Account & Messaging Rules
- Dynamic unlimited WhatsApp account slots with a hardware-calculated **advisory safe capacity** (never a hard block; do not show the safe limit count in the sidebar label).
- Independent sandboxed Multi-Device sockets for each slot.
- **Safe Pairing:** Temporary pairing attempts that are closed or cancelled are never saved as ghost slots.
- **Logging In State:** Immediately after QR scan or phone pairing code verification (`isNewLogin` / status `515`), hide the QR/code and show the professional `Logging in...` authenticating view until connected.
- **Mobile Logout Behavior:** When logged out from the mobile device (`401`), purge auth credentials immediately but keep the slot card visible as **`Logged out`** with **Reconnect** and **Remove** options.
- **Permanent Removal:** Clicking **Remove** or calling `DELETE /api/whatsapp/accounts/:sessionId` permanently deletes auth keys, `WhatsAppSession` metadata, and the local session folder.
- **No Mobile Chat Sync:** `syncFullHistory: false` and `shouldSyncHistoryMessage: () => false`. Only API and web-interface messages appear in Chats.
- **Strict Media Picker:** Image accepts images only, Video accepts videos only, Audio accepts audio only, and Document accepts any file format sent strictly as a WhatsApp document.
- **Random Send Toggle:** Persistent MongoDB setting (`AppSetting` key `random_send_enabled`) controlled via UI toggle and `GET/POST /api/whatsapp/random-send`. When ON, `POST /api/messages/send` without `senderAccount` auto-picks a random connected account.

## 5. Security & Ports
- Main Server Port: Configured in `.env` (`PORT=4000`).
- Standalone Client Console Port: `CLIENT_PORT=5000` (`node index.js`).
- PIN Authentication: 6-digit security PIN (`APP_PIN=123456` in `.env`). All `/api/*` endpoints accept `x-api-pin`, `Authorization: Bearer <PIN>`, or `?pin=<PIN>`.
- Session Guard: Refreshing keeps the session unlocked; unauthenticated `GET /` redirects directly to `/auth/pin` with `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`.
- Mobile PIN Keypad: Suppress native mobile virtual keyboard (`readonly` + `inputmode="none"`).

## 6. MongoDB-First Session Persistence (Strict Requirement)
- Every WhatsApp account session (`creds.json` + Signal keys) **MUST** be stored in MongoDB (`WhatsAppAuthState` collection) using `useMongoAuthState` (`src/services/whatsapp/mongoAuthState.js`).
- MongoDB is the single source of truth; local disk is used only as a fallback when MongoDB is temporarily unreachable or for one-time legacy import.
- Never replace `useMongoAuthState` with disk-only `useMultiFileAuthState`.
- On reconnect/logout, always purge the old session from MongoDB (`clearMongoSession`) before starting a fresh socket.
