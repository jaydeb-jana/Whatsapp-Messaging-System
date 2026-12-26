# WhatsApp Messaging System (WhatsFlow Pro)

> **Enterprise Multi-Account WhatsApp Gateway & Headless Full-Control REST API**

Built with **Node.js, Express.js, EJS, Vanilla JS/CSS, Baileys v7 (`@whiskeysockets/baileys`), MongoDB (Mongoose), and Socket.IO**.

Once hosted, you can manage everything **100% via REST API** without ever opening the dashboard — link numbers via **QR Code** or **8-digit Phone Pairing Code**, check linked account codes, toggle **Random Send**, permanently delete accounts, and dispatch **Text (English, Bengali & Unicode), Image, Video, Audio, and Document** messages.

---

## Key Features

- **Headless Full-Control REST API:**
  - Link accounts via live QR Code (`POST /api/whatsapp/link/qr` & `GET /api/whatsapp/qr/:sessionId?format=png`) or 8-digit Phone Pairing Code (`POST /api/whatsapp/link/phone`).
  - Query linked accounts and exact sender codes (`GET /api/whatsapp/linked`).
  - Toggle global **Random Send** mode (`GET` / `POST /api/whatsapp/random-send`), persisted in MongoDB.
  - Reconnect, disconnect, cancel temporary pairing, or permanently delete accounts (`DELETE /api/whatsapp/accounts/:sessionId`).
- **MongoDB-First Session Persistence:**
  - Every WhatsApp session (`creds.json` and all Baileys Signal keys) is stored in MongoDB (`WhatsAppAuthState` collection) via `useMongoAuthState`.
  - Global settings (such as Random Send ON/OFF) persist in MongoDB (`AppSetting` collection).
  - Embedded persistent MongoDB (WiredTiger) automatically starts locally if no external `MONGODB_URI` is configured.
- **Dynamic Unlimited Multi-Account Manager:**
  - Advisory hardware-calculated safe capacity display (no hard account cap).
  - Professional **`Logging in...`** transition immediately after QR scan or phone code verification (for both pairing methods).
  - Remote logout from mobile (`401`) purges auth keys immediately while keeping the slot card visible as **`Logged out`** with **Reconnect** and **Remove** options.
  - Permanent deletion removes all `WhatsAppAuthState` keys, `WhatsAppSession` records, and the local disk folder.
- **Live Send Message & Chat Workspace (`/messages/send`):**
  - Strictly disables mobile chat history sync (`syncFullHistory: false`, `shouldSyncHistoryMessage: () => false`). Only API and web-interface messages appear.
  - Explicit attachment picker menu: **Image** (photos only), **Video** (videos only), **Audio** (audio only), and **Document** (any file sent strictly as a WhatsApp document).
  - Full Dark / Light Mode, Privacy Hide Mode, and zero native browser `alert()`/`confirm()`/`prompt()` dialogs.
- **Standalone API Client Console (`index.js`):**
  - Zero-dependency interactive client app on `http://localhost:5000` (`node index.js`) powered 100% by the Headless REST API, complete with a **Live API Inspector**.

---

## Project Structure

```text
├── server.js                              # Main API server & web dashboard (port 4000)
├── index.js                               # Standalone headless API client console (port 5000)
├── src/
│   ├── config/                            # Database & PIN configuration
│   ├── controllers/                       # Dashboard, WhatsApp, Message & Auth controllers
│   ├── middleware/                        # PIN auth, Multer upload, rate limiter, security headers
│   ├── models/                            # Message, WhatsAppSession, WhatsAppAuthState, AppSetting, ActivityLog
│   ├── routes/                            # Web views & /api/* REST routes
│   ├── services/
│   │   ├── settingsService.js             # Persistent MongoDB settings (Random Send toggle)
│   │   └── whatsapp/
│   │       ├── baileysService.js          # Multi-account Baileys v7 socket lifecycle
│   │       ├── mongoAuthState.js          # MongoDB-first Baileys auth persistence
│   │       ├── messageService.js          # Text/media/document dispatcher + random sender
│   │       └── sessionStore.js            # Disk fallback & cleanup helpers
│   ├── sockets/                           # Socket.IO real-time event handler
│   └── utils/                             # Logger & E.164 phone validator
├── views/                                 # EJS templates (dashboard, connect, chat, history, docs, auth)
├── public/                                # Vanilla CSS & JS assets
└── test/                                  # Automated multi-account & system tests
```

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure `.env`
```env
PORT=4000
APP_PIN=123456
APP_NAME="WhatsFlow Pro"
MONGODB_URI=mongodb://127.0.0.1:27017/whatsapp_platform
USE_MEMORY_DB_FALLBACK=true
MAX_FILE_SIZE_MB=50
```

### 3. Run the Main Server (Port 4000)
```bash
npm start
# or
node server.js
```

### 4. Run the Standalone API Client Console (Port 5000, Optional)
```bash
node index.js
```

---

## Authentication

All `/api/*` endpoints require your 6-digit `APP_PIN` using any one of:
- Header: `x-api-pin: 123456`
- Header: `Authorization: Bearer 123456`
- Query param: `?pin=123456`

---

## Headless REST API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/whatsapp/link/qr` | One-call QR pairing; allocates a slot and returns live `qrDataUrl` & `qrCode`. |
| `GET` | `/api/whatsapp/qr/:sessionId` | Poll latest QR code as JSON (or add `?format=png` for raw PNG image). |
| `POST` | `/api/whatsapp/link/phone` | One-call 8-digit phone number pairing code (`{ phoneNumber, countryCode }`). |
| `GET` | `/api/whatsapp/linked` | List linked/connected account count, phone numbers, sender `code`, and `randomSendEnabled`. |
| `GET` | `/api/whatsapp/accounts` | List all account slots, live statuses, and server safe capacity. |
| `GET` | `/api/whatsapp/accounts/:sessionId` | Poll a single account status until `connected: true`. |
| `GET` | `/api/whatsapp/random-send` | Get global Random Send toggle state (`ON` / `OFF`). |
| `POST` | `/api/whatsapp/random-send` | Set global Random Send mode (`{ "enabled": true \| false }`). |
| `POST` | `/api/whatsapp/reconnect` | Purge old session keys from MongoDB and start a fresh handshake. |
| `POST` | `/api/whatsapp/disconnect` | Disconnect or log out an account (`logout: true` clears credentials). |
| `DELETE` | `/api/whatsapp/pairing/:sessionId` | Cancel an unfinished temporary pairing attempt. |
| `DELETE` | `/api/whatsapp/accounts/:sessionId` | Permanently delete account from memory, MongoDB, and disk. |
| `POST` | `/api/messages/send` | Send `text`, `image`, `video`, `audio`, or `document` (supports `senderAccount: "random"`). |
| `GET` | `/api/messages/conversations` | List API & web-interface conversations (no mobile chats). |
| `GET` | `/api/messages/conversation/:recipient` | Get all messages in a conversation thread. |
| `GET` | `/api/messages/history` | Filterable message history & audit log. |
| `GET` | `/api/stats` | Real-time dashboard statistics. |

---

## Testing

```bash
node test/multiAccount.test.js
```

---

## License
ISC License © 2026 WhatsFlow Pro.
