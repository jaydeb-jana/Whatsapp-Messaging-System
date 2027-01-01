const {
  makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const QRCode = require('qrcode');
const mongoose = require('mongoose');
const { getSessionPath, hasExistingSession, clearSession } = require('./sessionStore');
const {
  useMongoAuthState,
  hasSavedMongoSession,
  clearMongoSession,
  syncMongoToDisk
} = require('./mongoAuthState');
const WhatsAppSession = require('../../models/WhatsAppSession');
const WhatsAppAuthState = require('../../models/WhatsAppAuthState');
const ActivityLog = require('../../models/ActivityLog');
const { calculateServerCapacity } = require('../../utils/serverCapacity');
const logger = require('../../utils/logger');

const CAPACITY_CACHE_TTL_MS = 5000;

class SingleAccountSession {
  constructor(slotNumber, ioCallback) {
    this.slot = slotNumber;
    this.sessionId = `account_${slotNumber}`;
    this.label = `Account ${slotNumber}`;
    this.socket = null;
    this.status = 'disconnected'; // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
    this.qrCode = null;
    this.qrDataUrl = null;
    this.qrTimestamp = null;
    this.qrExpirySeconds = 45;
    this.pairingCode = null;
    this.accountInfo = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = Infinity; // Never permanently abandon a valid saved session
    this.isReconnecting = false;
    this.isExplicitDisconnect = false;
    this.reconnectTimeout = null;
    this.lastConnectedAt = null;
    this.silentLogger = pino({ level: 'silent' });
    this.broadcast = ioCallback;
    this.isAdded = hasExistingSession(this.sessionId);
    this.disconnectReason = null;
  }

  getStatus() {
    return {
      slot: this.slot,
      sessionId: this.sessionId,
      label: this.label,
      isAdded: this.isAdded,
      status: this.status,
      connected: this.status === 'connected',
      connecting: this.status === 'connecting',
      reconnecting: this.status === 'reconnecting',
      accountInfo: this.accountInfo,
      disconnectReason: this.disconnectReason,
      qrCode: this.status === 'connected' ? null : this.qrCode,
      qrDataUrl: this.status === 'connected' ? null : this.qrDataUrl,
      qrTimestamp: this.qrTimestamp,
      qrExpirySeconds: this.qrExpirySeconds,
      pairingCode: this.pairingCode,
      reconnectAttempts: this.reconnectAttempts,
      hasSavedSession: hasExistingSession(this.sessionId)
    };
  }

  isConnected() {
    return this.status === 'connected' && !!this.socket;
  }

  async updateDatabase(status, extraData = {}) {
    try {
      if (mongoose.connection.readyState !== 1) return;
      const updateData = {
        status,
        lastActive: new Date(),
        ...extraData
      };

      await WhatsAppSession.findOneAndUpdate(
        { sessionId: this.sessionId },
        { $set: updateData },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (err) {
      logger.error(`Failed to update DB for [${this.sessionId}]:`, err.message);
    }
  }

  async logActivity(event, details, level = 'info', meta = {}) {
    try {
      if (mongoose.connection.readyState !== 1) return;
      await ActivityLog.create({
        type: 'connection',
        event,
        details: `[${this.label}] ${details}`,
        level,
        meta: { sessionId: this.sessionId, slot: this.slot, ...meta }
      });
    } catch (err) {
      logger.error(`Failed to log activity for [${this.sessionId}]:`, err.message);
    }
  }

  async initSocket(forceFresh = false) {
    if (!forceFresh && (this.status === 'connecting' || this.status === 'connected')) {
      logger.info(`[${this.label}] Socket already in state: ${this.status}`);
      return this.getStatus();
    }

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    // If forcing fresh, purge old session files on disk and Database records
    if (forceFresh) {
      logger.info(`[${this.label}] Explicit fresh pairing requested. Purging previous session...`);
      await clearMongoSession(this.sessionId);
      this.qrCode = null;
      this.qrDataUrl = null;
      this.pairingCode = null;
      this.pairingPhoneNumber = null;
    }

    this.isExplicitDisconnect = false;
    this.status = this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting';

    this.broadcast('whatsapp:status', this.getStatus());
    this.broadcast('whatsapp:account_update', this.getStatus());
    await this.updateDatabase(this.status);

    try {
      // Sync any saved MongoDB credentials to disk cache if available
      await syncMongoToDisk(this.sessionId);

      const { state, saveCreds } = await useMongoAuthState(this.sessionId);
      let version;
      try {
        const vInfo = await fetchLatestBaileysVersion();
        version = vInfo.version;
      } catch (vErr) {
        version = [2, 3000, 1015901307];
      }

      logger.info(`Initializing Baileys for [${this.label}] with version [${version.join('.')}]...`);

      if (this.socket) {
        try {
          this.socket.ev.removeAllListeners();
          if (this.socket.ws) this.socket.ws.close();
        } catch (cleanupErr) {
          // ignore
        }
        this.socket = null;
      }

      this.socket = makeWASocket({
        version,
        auth: state,
        logger: this.silentLogger,
        printQRInTerminal: false,
        browser: Browsers.ubuntu('Chrome'),
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 15000,
        retryRequestDelayMs: 250,
        markOnlineOnConnect: false,
        emitOwnEvents: false,
        syncFullHistory: false,
        shouldSyncHistoryMessage: () => false
      });

      this.socket.ev.on('creds.update', saveCreds);

      this.socket.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr, isNewLogin } = update;

        if (isNewLogin) {
          this.qrCode = null;
          this.qrDataUrl = null;
          this.pairingCode = null;
          logger.info(`[${this.label}] Device verified on phone (isNewLogin=true). Logging in...`);
          this.broadcast('whatsapp:authenticating', {
            slot: this.slot,
            sessionId: this.sessionId,
            label: this.label,
            stage: 'verified'
          });
        }

        if (qr) {
          this.qrCode = qr;
          this.qrTimestamp = Date.now();
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, {
              margin: 2,
              scale: 8,
              color: { dark: '#0f172a', light: '#ffffff' }
            });
            logger.info(`[${this.label}] New QR code generated.`);

            this.broadcast('whatsapp:qr', {
              slot: this.slot,
              sessionId: this.sessionId,
              label: this.label,
              qrDataUrl: this.qrDataUrl,
              qrTimestamp: this.qrTimestamp,
              qrExpirySeconds: this.qrExpirySeconds
            });

            await this.updateDatabase(this.status, { qrGeneratedAt: new Date() });
          } catch (qrErr) {
            logger.error(`[${this.label}] QR generation failed:`, qrErr);
          }
        }

        if (connection === 'open') {
          this.status = 'connected';
          this.qrCode = null;
          this.qrDataUrl = null;
          this.pairingCode = null;
          this.reconnectAttempts = 0;
          this.isReconnecting = false;

          let rawPhone = '';
          let jid = '';
          let name = `WhatsApp Account #${this.slot}`;

          if (this.socket.user) {
            jid = this.socket.user.id;
            rawPhone = jid.split(':')[0].split('@')[0];
            name = this.socket.user.name || this.socket.user.notify || `+${rawPhone}`;
          }

          this.accountInfo = {
            phoneNumber: rawPhone,
            formattedPhone: `+${rawPhone}`,
            name,
            jid,
            connectedAt: new Date()
          };

          this.isAdded = true;
          this.disconnectReason = null;
          this.lastConnectedAt = Date.now();
          logger.success(`[${this.label}] Connected successfully! Account: ${this.accountInfo.name} (${this.accountInfo.formattedPhone})`);

          await this.updateDatabase('connected', {
            phoneNumber: rawPhone,
            pushName: name,
            jid,
            connectedAt: new Date(),
            reconnectCount: 0
          });

          await this.logActivity(
            'Connected',
            `Connected as ${this.accountInfo.name} (+${rawPhone})`,
            'success',
            { phoneNumber: rawPhone, jid }
          );

          this.broadcast('whatsapp:connected', {
            slot: this.slot,
            sessionId: this.sessionId,
            label: this.label,
            status: 'connected',
            accountInfo: this.accountInfo
          });
          this.broadcast('whatsapp:account_update', this.getStatus());
        }

        if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const isRemoteLogout = statusCode === DisconnectReason.loggedOut || statusCode === 401;
          const shouldReconnect = !isRemoteLogout && !this.isExplicitDisconnect;

          logger.warn(`[${this.label}] Connection closed. StatusCode: ${statusCode}`);

          if (statusCode === 515) {
            this.qrCode = null;
            this.qrDataUrl = null;
            this.pairingCode = null;
            logger.info(`[${this.label}] Connection restart requested by WhatsApp (StatusCode 515). Finalizing authentication handshake...`);
            this.broadcast('whatsapp:authenticating', {
              slot: this.slot,
              sessionId: this.sessionId,
              label: this.label,
              stage: 'finalizing'
            });
          }

          if (isRemoteLogout) {
            // Logged out from mobile phone:
            // Purge auth credentials immediately so no invalid session remains,
            // but KEEP the slot visible on the dashboard so the user can either Login Again or Delete it.
            if (this.reconnectTimeout) {
              clearTimeout(this.reconnectTimeout);
              this.reconnectTimeout = null;
            }
            if (this.socket) {
              try {
                this.socket.ev.removeAllListeners();
                if (this.socket.ws) this.socket.ws.close();
              } catch (closeErr) {
                // ignore
              }
              this.socket = null;
            }

            this.status = 'disconnected';
            this.isAdded = true;
            this.isPendingPairing = false;
            this.accountInfo = null;
            this.disconnectReason = 'Logged out from mobile device';
            this.qrCode = null;
            this.qrDataUrl = null;
            this.pairingCode = null;
            this.pairingPhoneNumber = null;
            this.reconnectAttempts = 0;
            this.isReconnecting = false;

            await clearMongoSession(this.sessionId, true);
            if (this.sessionId === 'account_1') {
              await clearMongoSession('default', true);
            }

            await this.updateDatabase('disconnected', {
              disconnectedAt: new Date(),
              'metadata.disconnectReason': 'Logged out from mobile device'
            });

            logger.info(`[${this.label}] Logged out from mobile device. Auth keys purged; slot kept visible for Reconnect or Delete.`);

            await this.logActivity(
              'Logged Out from Phone',
              'Account was logged out from mobile device. Auth keys purged; awaiting Reconnect or Delete.',
              'warn'
            );

            this.broadcast('whatsapp:disconnected', {
              slot: this.slot,
              sessionId: this.sessionId,
              label: this.label,
              status: 'disconnected',
              reason: 'Logged out from mobile device',
              disconnectReason: 'Logged out from mobile device'
            });
            this.broadcast('whatsapp:account_update', this.getStatus());
          } else if (this.isExplicitDisconnect) {
            this.status = 'disconnected';
            this.accountInfo = null;
            this.qrCode = null;
            this.qrDataUrl = null;
            this.reconnectAttempts = 0;
            this.isReconnecting = false;

            await this.updateDatabase('disconnected', { disconnectedAt: new Date() });
            await this.logActivity(
              'Disconnected',
              'Disconnected by user',
              'warn'
            );

            this.broadcast('whatsapp:disconnected', {
              slot: this.slot,
              sessionId: this.sessionId,
              label: this.label,
              status: 'disconnected',
              reason: 'User disconnected'
            });
            this.broadcast('whatsapp:account_update', this.getStatus());
          } else if (shouldReconnect) {
            this.status = 'reconnecting';
            this.reconnectAttempts += 1;
            this.isReconnecting = true;

            const isQuickRestart = statusCode === 515 || statusCode === DisconnectReason.restartRequired;
            const backoffMs = isQuickRestart
              ? 1200
              : Math.min(2000 * Math.pow(1.5, Math.min(this.reconnectAttempts - 1, 10)), 60000);

            logger.info(`[${this.label}] Scheduling auto-reconnect attempt #${this.reconnectAttempts} in ${backoffMs}ms (code=${statusCode ?? 'unknown'})...`);

            await this.updateDatabase('reconnecting', { reconnectCount: this.reconnectAttempts });

            this.broadcast('whatsapp:reconnecting', {
              slot: this.slot,
              sessionId: this.sessionId,
              label: this.label,
              status: 'reconnecting',
              attempt: this.reconnectAttempts
            });
            this.broadcast('whatsapp:account_update', this.getStatus());

            if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
            this.reconnectTimeout = setTimeout(() => {
              this.initSocket().catch((err) => {
                logger.error(`[${this.label}] Reconnection error:`, err.message || err);
              });
            }, backoffMs);
          }
        }
      });

      return this.getStatus();
    } catch (err) {
      this.status = 'disconnected';
      logger.error(`[${this.label}] Error initializing Baileys socket:`, err);
      this.broadcast('whatsapp:account_update', this.getStatus());
      await this.updateDatabase('disconnected');
      throw err;
    }
  }

  async disconnect(logout = true) {
    logger.info(`[${this.label}] Disconnecting (logout=${logout})...`);
    this.isExplicitDisconnect = true;

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    try {
      if (this.socket) {
        if (logout) {
          try {
            await this.socket.logout();
          } catch (logoutErr) {
            logger.warn(`[${this.label}] Socket logout warning:`, logoutErr.message);
          }
        }
        try {
          this.socket.ev.removeAllListeners();
          if (this.socket.ws) this.socket.ws.close();
        } catch (closeErr) {
          // ignore
        }
        this.socket = null;
      }

      if (logout) {
        await clearMongoSession(this.sessionId);
      }

      this.status = 'disconnected';
      this.accountInfo = null;
      this.qrCode = null;
      this.qrDataUrl = null;
      this.pairingCode = null;
      this.reconnectAttempts = 0;

      await this.updateDatabase('disconnected', { disconnectedAt: new Date() });
      await this.logActivity(
        logout ? 'Logged Out' : 'Disconnected',
        logout ? 'Account session purged and logged out' : 'Socket disconnected',
        'info'
      );

      this.broadcast('whatsapp:disconnected', {
        slot: this.slot,
        sessionId: this.sessionId,
        label: this.label,
        status: 'disconnected',
        reason: logout ? 'Logged out' : 'Disconnected'
      });
      this.broadcast('whatsapp:account_update', this.getStatus());

      return { success: true, message: `Account ${this.slot} disconnected successfully` };
    } catch (err) {
      logger.error(`[${this.label}] Disconnect error:`, err);
      return { success: false, error: err.message };
    }
  }

  async reconnect(forceFresh = true) {
    logger.info(`[${this.label}] Explicit reconnect triggered (forceFresh=${forceFresh}). Purging old session files and resetting socket...`);

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.socket) {
      try {
        this.socket.ev.removeAllListeners();
        if (this.socket.ws) this.socket.ws.close();
      } catch (cleanupErr) {
        // ignore
      }
      this.socket = null;
    }

    if (forceFresh) {
      await clearMongoSession(this.sessionId);
      logger.info(`[${this.label}] Purged session from Database and disk for clean reconnection.`);
    }

    this.status = 'disconnected';
    this.qrCode = null;
    this.qrDataUrl = null;
    this.pairingCode = null;
    this.pairingPhoneNumber = null;
    this.reconnectAttempts = 0;
    this.isReconnecting = false;
    this.isExplicitDisconnect = false;

    return await this.initSocket(false);
  }

  async requestPairingCode(phoneNumber) {
    if (!phoneNumber) {
      throw new Error('Phone number is required');
    }
    const cleanNumber = phoneNumber.toString().replace(/\D/g, '');
    if (cleanNumber.length < 8 || cleanNumber.length > 15) {
      throw new Error('Please enter a valid phone number with country code (8-15 digits, e.g. 8801712345678)');
    }

    if (this.isConnected()) {
      throw new Error(`${this.label} is already connected.`);
    }

    // Ensure socket is initialized
    if (!this.socket || this.status === 'disconnected') {
      await this.initSocket();
    }

    // Wait until socket's WS is open and ready to accept pairing request
    const maxWaitMs = 15000;
    const start = Date.now();
    while ((!this.socket || !this.socket.ws || !this.socket.ws.isOpen) && (Date.now() - start < maxWaitMs)) {
      await new Promise(r => setTimeout(r, 250));
    }

    if (!this.socket || !this.socket.ws || !this.socket.ws.isOpen) {
      throw new Error('WhatsApp server connection could not be established in time. Please try again.');
    }

    try {
      const code = await this.socket.requestPairingCode(cleanNumber);
      const formattedCode = code ? (code.match(/.{1,4}/g)?.join('-') || code) : code;
      this.pairingCode = formattedCode;

      logger.info(`[${this.label}] Pairing code generated for +${cleanNumber}: ${formattedCode}`);

      this.broadcast('whatsapp:pairing_code', {
        slot: this.slot,
        sessionId: this.sessionId,
        label: this.label,
        code,
        formattedCode,
        phoneNumber: cleanNumber
      });

      return {
        success: true,
        code,
        formattedCode,
        phoneNumber: cleanNumber,
        slot: this.slot,
        sessionId: this.sessionId
      };
    } catch (err) {
      logger.error(`[${this.label}] requestPairingCode error:`, err);
      throw new Error(err.message || 'Failed to request pairing code from WhatsApp');
    }
  }
}

class MultiAccountBaileysService {
  constructor() {
    this.io = null;
    this.accounts = new Map();
    this._capacityCache = null;
    this._capacityCacheTime = 0;

    // Initialize slots up to initial hardware safe capacity
    this.syncCapacitySlots();
  }

  getCapacityInfo(forceRefresh = false) {
    const now = Date.now();
    if (forceRefresh || !this._capacityCache || (now - this._capacityCacheTime) > CAPACITY_CACHE_TTL_MS) {
      this._capacityCache = calculateServerCapacity();
      this._capacityCacheTime = now;
    }
    return this._capacityCache;
  }

  _highestExistingSlot() {
    let highest = 1;
    for (const session of this.accounts.values()) {
      if ((session.isAdded || session.isConnected() || session.status === 'connecting' || session.status === 'reconnecting') && session.slot > highest) {
        highest = session.slot;
      }
    }
    return highest;
  }

  // Advisory Safe Capacity recommended by host hardware (CPU, RAM, Disk)
  get maxAccounts() {
    return this.getCapacityInfo().safeMaxAccounts;
  }

  _slotPoolSize() {
    return Math.max(this.maxAccounts, this._highestExistingSlot());
  }

  ensureSlot(slotNumber) {
    const slot = parseInt(slotNumber, 10);
    if (!slot || slot < 1) return this.accounts.get('account_1');
    const sessionId = `account_${slot}`;
    if (!this.accounts.has(sessionId)) {
      this.accounts.set(sessionId, new SingleAccountSession(slot, (event, data) => this.broadcast(event, data)));
    }
    return this.accounts.get(sessionId);
  }

  syncCapacitySlots() {
    const poolSize = this._slotPoolSize();
    for (let slot = 1; slot <= poolSize; slot++) {
      this.ensureSlot(slot);
    }
  }

  setSocketIO(io) {
    this.io = io;
  }

  broadcast(event, data) {
    if (this.io) {
      this.io.emit(event, data);
    }
  }

  // Normalize sessionId (supports 'default' -> 'account_1', 2 or '2' -> 'account_2')
  normalizeSessionId(sessionId) {
    if (!sessionId || sessionId === 'default') return 'account_1';
    if (typeof sessionId === 'number') return `account_${sessionId}`;
    const trimmed = String(sessionId).trim();
    if (/^\d+$/.test(trimmed)) return `account_${trimmed}`;
    return trimmed;
  }

  getAccount(sessionId) {
    const id = this.normalizeSessionId(sessionId);
    const match = /^account_(\d+)$/.exec(id);
    if (match) {
      const slot = parseInt(match[1], 10);
      if (slot >= 1) {
        return this.ensureSlot(slot);
      }
    }
    return this.accounts.get(id) || this.ensureSlot(1);
  }

  getAllAccounts() {
    this.syncCapacitySlots();
    const list = [];
    const poolSize = this._slotPoolSize();
    for (let slot = 1; slot <= poolSize; slot++) {
      const session = this.ensureSlot(slot);
      list.push(session.getStatus());
    }
    return list;
  }

  getConnectedAccounts() {
    return this.getAllAccounts().filter(acc => acc.connected);
  }

  getAddedAccounts() {
    return this.getAllAccounts().filter(acc => acc.isAdded);
  }

  startNewAccountPairing() {
    const safeLimit = this.maxAccounts;
    // Unlimited dynamic slots: no hard block when user adds beyond recommended safe limit
    for (let slot = 1; slot <= 500; slot++) {
      const session = this.ensureSlot(slot);
      const sessionId = session.sessionId;
      if (session && !session.isAdded && !session.isConnected()) {
        const exceedsSafeLimit = slot > safeLimit;
        if (exceedsSafeLimit) {
          logger.warn(`Starting pairing for ${session.label} (${sessionId}) — exceeds recommended safe limit (${safeLimit}).`);
        } else {
          logger.info(`Starting temporary pairing handshake for ${session.label} (${sessionId})...`);
        }
        // Purge any stale session files before pairing handshake
        session.reconnect(true).catch(err => {
          logger.warn(`Pairing initialization warning for ${session.label}:`, err.message);
        });
        return {
          success: true,
          slot: session.slot,
          sessionId: session.sessionId,
          label: session.label,
          exceedsSafeLimit,
          safeMaxAccounts: safeLimit
        };
      }
    }
    return {
      success: false,
      error: 'Unable to allocate a new pairing slot.'
    };
  }

  async waitForQr(sessionId, timeoutMs = 15000) {
    const id = this.normalizeSessionId(sessionId);
    const session = this.getAccount(id);
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (session.isConnected()) {
        return { connected: true, status: session.getStatus() };
      }
      if (session.qrDataUrl && session.qrCode) {
        return { connected: false, qrReady: true, status: session.getStatus() };
      }
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    return {
      connected: session.isConnected(),
      qrReady: Boolean(session.qrDataUrl && session.qrCode),
      timedOut: true,
      status: session.getStatus()
    };
  }

  async cancelPairing(sessionId) {
    const id = this.normalizeSessionId(sessionId);
    const session = this.accounts.get(id);
    if (!session) return { success: false, error: 'Account not found' };

    if (!session.isConnected()) {
      await session.disconnect(true);
      if (!hasExistingSession(id)) {
        session.isAdded = false;
      }
      logger.info(`Cancelled pending pairing for: ${session.label} (${id})`);
      this.broadcast('whatsapp:pairing_cancelled', { sessionId: id, slot: session.slot });
      this.broadcast('whatsapp:account_update', session.getStatus());
    }
    return { success: true };
  }

  addAccountSlot() {
    const safeLimit = this.maxAccounts;
    for (let slot = 1; slot <= 500; slot++) {
      const session = this.ensureSlot(slot);
      const sessionId = session.sessionId;
      if (session && !session.isAdded) {
        session.isAdded = true;
        const exceedsSafeLimit = slot > safeLimit;
        logger.info(`Added new WhatsApp account slot: ${session.label} (${sessionId})${exceedsSafeLimit ? ` [Beyond Safe Limit: ${safeLimit}]` : ''}`);
        this.broadcast('whatsapp:account_added', session.getStatus());
        this.broadcast('whatsapp:account_update', session.getStatus());
        return {
          success: true,
          account: session.getStatus(),
          exceedsSafeLimit,
          safeMaxAccounts: safeLimit,
          message: `${session.label} added successfully.`
        };
      }
    }
    return {
      success: false,
      error: 'Unable to allocate additional account slot.'
    };
  }

  async removeAccountSlot(sessionId) {
    const id = this.normalizeSessionId(sessionId);
    const session = this.accounts.get(id);

    // 1. Stop any pending reconnect timers & log out socket cleanly
    if (session) {
      session.isExplicitDisconnect = true;
      if (session.reconnectTimeout) {
        clearTimeout(session.reconnectTimeout);
        session.reconnectTimeout = null;
      }
      try {
        await session.disconnect(true);
      } catch (err) {
        logger.warn(`[${id}] Disconnect warning during permanent removal:`, err.message);
      }
    }

    // 2. Permanently purge all auth keys from MongoDB and remove disk folder
    const authCleanup = await clearMongoSession(id, true);
    let removedAuthKeys = authCleanup?.deletedCount || 0;

    // Prevent legacy 'default' folder from resurrecting account_1 on restart
    if (id === 'account_1') {
      const legacyCleanup = await clearMongoSession('default', true);
      removedAuthKeys += legacyCleanup?.deletedCount || 0;
    }

    // 3. Permanently delete session metadata records from MongoDB
    let removedSessions = 0;
    try {
      if (mongoose.connection.readyState === 1) {
        const res = await WhatsAppSession.deleteMany({ sessionId: id });
        removedSessions = res?.deletedCount || 0;
        if (id === 'account_1') {
          const legacyRes = await WhatsAppSession.deleteMany({ sessionId: 'default' });
          removedSessions += legacyRes?.deletedCount || 0;
        }
      }
    } catch (dbErr) {
      logger.warn(`Failed to delete session record for [${id}]:`, dbErr.message);
    }

    // 4. Reset in-memory slot state completely
    if (session) {
      session.isAdded = false;
      session.isPendingPairing = false;
      session.status = 'disconnected';
      session.accountInfo = null;
      session.qrCode = null;
      session.qrDataUrl = null;
      session.pairingCode = null;
      session.pairingPhoneNumber = null;
      session.reconnectAttempts = 0;
      session.isReconnecting = false;

      logger.info(
        `Permanently removed WhatsApp account: ${session.label} (${id}) [authKeys deleted: ${removedAuthKeys}, sessions deleted: ${removedSessions}]`
      );
      this.broadcast('whatsapp:account_removed', { sessionId: id, slot: session.slot });
      this.broadcast('whatsapp:account_update', session.getStatus());
      return {
        success: true,
        message: `${session.label} permanently removed from website and database.`,
        removedAuthKeys,
        removedSessions
      };
    }

    logger.info(
      `Permanently purged orphan WhatsApp session [${id}] [authKeys deleted: ${removedAuthKeys}, sessions deleted: ${removedSessions}]`
    );
    this.broadcast('whatsapp:account_removed', { sessionId: id });
    return {
      success: true,
      message: `Account [${id}] permanently removed from database.`,
      removedAuthKeys,
      removedSessions
    };
  }

  getStatus(sessionId) {
    if (sessionId) {
      return this.getAccount(sessionId).getStatus();
    }
    // Summary status: connected if ANY account is connected
    const all = this.getAllAccounts();
    const connectedAcc = all.find(acc => acc.connected) || all[0];
    const totalConnected = all.filter(acc => acc.connected).length;

    return {
      ...connectedAcc,
      totalConnected,
      maxAccounts: this.maxAccounts,
      serverCapacity: this.getCapacityInfo(),
      accounts: all
    };
  }

  isConnected(sessionId) {
    if (sessionId) {
      return this.getAccount(sessionId).isConnected();
    }
    // True if at least one account is connected
    for (const session of this.accounts.values()) {
      if (session.isConnected()) return true;
    }
    return false;
  }

  getSocket(sessionId) {
    if (sessionId) {
      return this.getAccount(sessionId).socket;
    }
    // Return first connected socket
    for (const session of this.accounts.values()) {
      if (session.isConnected()) return session.socket;
    }
    return null;
  }

  async initSocket(sessionId, forceFresh = false) {
    const targetSession = this.getAccount(sessionId);
    return await targetSession.initSocket(forceFresh);
  }

  async reconnect(sessionId, forceFresh = true) {
    const targetSession = this.getAccount(sessionId);
    return await targetSession.reconnect(forceFresh);
  }

  async disconnect(sessionId, logout = true) {
    if (typeof sessionId === 'boolean') {
      return await this.disconnectAll(sessionId);
    }
    const targetSession = this.getAccount(sessionId);
    return await targetSession.disconnect(logout);
  }

  async disconnectAll(logout = false) {
    const results = [];
    for (const session of this.accounts.values()) {
      if (session.socket || session.status !== 'disconnected') {
        results.push(await session.disconnect(logout));
      }
    }
    return results;
  }

  async requestPairingCode(sessionId, phoneNumber) {
    const id = this.normalizeSessionId(sessionId);
    const session = this.getAccount(id);
    if (!session) {
      throw new Error(`Account slot [${id}] not found`);
    }
    return await session.requestPairingCode(phoneNumber);
  }

  async waitForConnectedAccount(targetSessionId = null, timeoutMs = 45000) {
    const start = Date.now();
    const targetId = targetSessionId ? this.normalizeSessionId(targetSessionId) : null;

    // Kick off reconnect immediately if the target account has saved credentials but is idle/disconnected
    if (targetId) {
      const target = this.getAccount(targetId);
      if (target && !target.isConnected() && !target.isExplicitDisconnect && !target.isReconnecting && target.status !== 'connecting') {
        const hasCreds = await hasSavedMongoSession(targetId);
        if (hasCreds) {
          logger.info(`[Wake-Up] Triggering instant restore for ${target.label} (${targetId})...`);
          target.initSocket(false).catch(err => logger.warn(`[Wake-Up] Restore warning for ${targetId}:`, err.message));
        }
      }
    }

    while (Date.now() - start < timeoutMs) {
      if (targetId) {
        const acc = this.getAccount(targetId);
        if (acc && acc.isConnected()) return acc;
      } else {
        const connected = this.getConnectedAccounts();
        if (connected.length > 0) {
          return this.accounts.get(connected[0].sessionId) || null;
        }
      }

      // If no target is actively restoring/connecting and startup restore finished, no point waiting forever
      const anyConnecting = Array.from(this.accounts.values()).some(
        s => s.status === 'connecting' || s.status === 'reconnecting' || s.isReconnecting
      );
      if (!this.isRestoring && !anyConnecting) {
        // Double-check if any saved session exists; if so wait briefly once more, else stop early
        const waitedMs = Date.now() - start;
        if (waitedMs > 2500) break;
      }

      await new Promise(resolve => setTimeout(resolve, 400));
    }

    if (targetId) {
      const acc = this.getAccount(targetId);
      return acc && acc.isConnected() ? acc : null;
    }
    const connected = this.getConnectedAccounts();
    return connected.length > 0 ? (this.accounts.get(connected[0].sessionId) || null) : null;
  }

  startWatchdog(intervalMs = 30000) {
    if (this._watchdogTimer) return;
    this._watchdogTimer = setInterval(async () => {
      try {
        for (const session of this.accounts.values()) {
          if (!session.isAdded || session.isExplicitDisconnect || session.isPendingPairing) continue;
          if (session.disconnectReason && session.disconnectReason.toLowerCase().includes('logged out')) continue;

          // 1. Detect zombie/half-open WebSocket when status claims "connected"
          if (session.status === 'connected') {
            const ws = session.socket?.ws;
            const readyState = typeof ws?.readyState === 'number' ? ws.readyState : (ws?.socket?.readyState);
            if (!session.socket || (typeof readyState === 'number' && readyState > 1)) {
              logger.warn(`[Watchdog] Detected dead socket on ${session.label} (readyState=${readyState}). Triggering auto-recovery...`);
              session.status = 'reconnecting';
              session.initSocket(false).catch(err => {
                logger.warn(`[Watchdog] Recovery error for ${session.label}:`, err.message);
              });
            }
            continue;
          }

          // 2. Revive any saved account stuck in disconnected state (not logged out)
          if (session.status === 'disconnected' && !session.isReconnecting && !session.reconnectTimeout) {
            const hasCreds = await hasSavedMongoSession(session.sessionId);
            if (hasCreds) {
              logger.info(`[Watchdog] Reviving idle saved session for ${session.label} (${session.sessionId})...`);
              session.initSocket(false).catch(err => {
                logger.warn(`[Watchdog] Revive error for ${session.label}:`, err.message);
              });
            }
          }
        }
      } catch (err) {
        logger.warn('[Watchdog] Health check warning:', err.message);
      }
    }, intervalMs);

    if (typeof this._watchdogTimer.unref === 'function') {
      this._watchdogTimer.unref();
    }
    logger.info(`WhatsApp connection watchdog active (interval: ${Math.round(intervalMs / 1000)}s).`);
  }

  stopWatchdog() {
    if (this._watchdogTimer) {
      clearInterval(this._watchdogTimer);
      this._watchdogTimer = null;
    }
  }

  async autoRestoreAll() {
    this.isRestoring = true;
    try {
      await this._runAutoRestoreAll();
    } finally {
      this.isRestoring = false;
    }
    this.startWatchdog(30000);
  }

  async _runAutoRestoreAll() {
    let highestSlotToScan = this.maxAccounts;
    try {
      if (mongoose.connection.readyState === 1) {
        const dbSessionIds = await WhatsAppAuthState.distinct('sessionId');
        const dbSessions = await WhatsAppSession.find({}, { sessionId: 1, status: 1, metadata: 1 }).lean();
        for (const sid of dbSessionIds) {
          const match = /^account_(\d+)$/.exec(sid);
          if (match) {
            const slotNum = parseInt(match[1], 10);
            if (slotNum > highestSlotToScan) highestSlotToScan = slotNum;
          }
        }
        for (const doc of dbSessions) {
          const match = /^account_(\d+)$/.exec(doc.sessionId || '');
          if (match) {
            const slotNum = parseInt(match[1], 10);
            if (slotNum > highestSlotToScan) highestSlotToScan = slotNum;
          }
        }
        this._cachedDbSessions = new Map(dbSessions.map(d => [d.sessionId, d]));
      }
    } catch (err) {
      // ignore
    }

    logger.info(`Scanning ${highestSlotToScan} account slots (Safe Server Limit: ${this.maxAccounts}) for saved credentials in Database & Storage...`);
    let restoredCount = 0;
    for (let slot = 1; slot <= highestSlotToScan; slot++) {
      const sessionId = `account_${slot}`;
      // Also check if legacy 'default' session exists and migrate it to account_1
      if (slot === 1 && hasExistingSession('default') && !hasExistingSession('account_1')) {
        logger.info('Migrating legacy default session to account_1...');
        const fs = require('fs');
        const path = require('path');
        const defaultPath = getSessionPath('default');
        const account1Path = getSessionPath('account_1');
        fs.cpSync(defaultPath, account1Path, { recursive: true });
      }

      // 1. Sync from MongoDB to disk if present
      await syncMongoToDisk(sessionId);

      // 2. Check if credentials exist in MongoDB or on disk
      const hasSaved = await hasSavedMongoSession(sessionId);
      if (hasSaved) {
        logger.info(`Found saved credentials for Account #${slot} (${sessionId}) in Database. Auto-restoring connection in background...`);
        const session = this.ensureSlot(slot);
        session.isAdded = true;
        session.initSocket(false).catch(err => {
          logger.warn(`Failed to auto-restore Account #${slot}:`, err.message);
        });
        restoredCount++;
      } else if (this._cachedDbSessions && this._cachedDbSessions.has(sessionId)) {
        // Keep logged-out / disconnected accounts visible so user can Login Again or Delete
        const dbDoc = this._cachedDbSessions.get(sessionId);
        const session = this.ensureSlot(slot);
        session.isAdded = true;
        session.status = 'disconnected';
        session.disconnectReason = dbDoc?.metadata?.disconnectReason || 'Disconnected';
        logger.info(`Restored Account #${slot} (${sessionId}) as [${session.disconnectReason}] — awaiting Reconnect or Delete.`);
      }
    }
    if (restoredCount === 0) {
      logger.info('No saved WhatsApp accounts found in Database. Link devices via /whatsapp/connect.');
    }
  }
}

const baileysService = new MultiAccountBaileysService();

module.exports = baileysService;
