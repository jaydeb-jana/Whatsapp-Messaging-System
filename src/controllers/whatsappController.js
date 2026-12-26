const baileysService = require('../services/whatsapp/baileysService');
const { getRandomSendEnabled, setRandomSendEnabled } = require('../services/settingsService');
const logger = require('../utils/logger');

exports.renderConnect = async (req, res, next) => {
  try {
    const addedAccounts = baileysService.getAddedAccounts();
    const slot = req.query.slot || (addedAccounts.length > 0 ? addedAccounts[0].sessionId : 'account_1');
    const currentAccount = baileysService.getAccount(slot);
    const statusInfo = currentAccount.getStatus();

    const serverCapacity = baileysService.getCapacityInfo();
    const randomSendEnabled = await getRandomSendEnabled();

    res.render('whatsapp/connect', {
      title: 'WhatsApp Connection Management',
      page: 'connect',
      accounts: addedAccounts,
      allAccounts: baileysService.getAllAccounts(),
      maxAccounts: baileysService.maxAccounts,
      serverCapacity,
      selectedSlot: currentAccount.slot,
      selectedSessionId: currentAccount.sessionId,
      statusInfo,
      connectedCount: baileysService.getConnectedAccounts().length,
      addedCount: addedAccounts.length,
      randomSendEnabled
    });
  } catch (err) {
    logger.error('Error rendering WhatsApp connect page:', err);
    next(err);
  }
};

exports.getStatus = (req, res) => {
  try {
    const sessionId = req.query.sessionId || req.query.slot;
    const statusInfo = baileysService.getStatus(sessionId);
    return res.json({
      success: true,
      data: statusInfo,
      accounts: baileysService.getAllAccounts(),
      addedAccounts: baileysService.getAddedAccounts()
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.getAllAccountsApi = (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const serverCapacity = baileysService.getCapacityInfo(forceRefresh);
    return res.json({
      success: true,
      accounts: baileysService.getAllAccounts(),
      addedAccounts: baileysService.getAddedAccounts(),
      connectedCount: baileysService.getConnectedAccounts().length,
      addedCount: baileysService.getAddedAccounts().length,
      maxAccounts: baileysService.maxAccounts,
      serverCapacity
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.getLinkedAccountsApi = async (req, res) => {
  try {
    const connectedOnly = req.query.connectedOnly === '1' || req.query.connectedOnly === 'true';
    const source = connectedOnly ? baileysService.getConnectedAccounts() : baileysService.getAddedAccounts();
    const randomSendEnabled = await getRandomSendEnabled();
    const accounts = source.map(acc => ({
      code: acc.sessionId,
      senderAccount: acc.sessionId,
      slot: acc.slot,
      label: acc.label,
      phoneNumber: acc.accountInfo?.phoneNumber || null,
      formattedPhone: acc.accountInfo?.formattedPhone || null,
      name: acc.accountInfo?.name || null,
      status: acc.status,
      connected: Boolean(acc.connected)
    }));

    return res.json({
      success: true,
      randomSendEnabled,
      totalLinked: baileysService.getAddedAccounts().length,
      totalConnected: baileysService.getConnectedAccounts().length,
      accounts,
      usage: {
        specificSender: 'Pass senderAccount: "<code>" to POST /api/messages/send',
        randomSender: 'When randomSendEnabled is true (or senderAccount: "random"), messages auto-pick a random connected account',
        toggleApi: 'POST /api/whatsapp/random-send with { "enabled": true | false }'
      }
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.getRandomSendApi = async (req, res) => {
  try {
    const randomSendEnabled = await getRandomSendEnabled();
    return res.json({
      success: true,
      randomSendEnabled,
      enabled: randomSendEnabled
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.setRandomSendApi = async (req, res) => {
  try {
    const current = await getRandomSendEnabled();
    let nextValue;

    if (typeof req.body?.enabled === 'boolean') {
      nextValue = req.body.enabled;
    } else if (req.body?.enabled === 'true' || req.body?.enabled === '1' || req.body?.enabled === 1) {
      nextValue = true;
    } else if (req.body?.enabled === 'false' || req.body?.enabled === '0' || req.body?.enabled === 0) {
      nextValue = false;
    } else {
      // If no explicit value passed, toggle current state
      nextValue = !current;
    }

    const saved = await setRandomSendEnabled(nextValue);
    logger.info(`Random Send mode ${saved ? 'ENABLED' : 'DISABLED'} (stored in MongoDB).`);

    baileysService.broadcast('whatsapp:settings_update', { randomSendEnabled: saved });

    return res.json({
      success: true,
      randomSendEnabled: saved,
      enabled: saved,
      message: saved
        ? 'Random Send enabled. API calls without senderAccount will pick a random connected number.'
        : 'Random Send disabled. API calls without senderAccount will use the first connected number.'
    });
  } catch (err) {
    logger.error('Error updating Random Send setting:', err);
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.startPairingApi = (req, res) => {
  try {
    const result = baileysService.startNewAccountPairing();
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err) {
    logger.error('Error starting new account pairing:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to start pairing'
    });
  }
};

function normalizePhoneInput(phoneNumber, countryCode) {
  let cleanPhone = String(phoneNumber || '').replace(/\D/g, '');
  const cleanCountry = countryCode ? String(countryCode).replace(/\D/g, '') : '';

  if (cleanPhone.startsWith('00')) {
    cleanPhone = cleanPhone.substring(2);
  }

  if (cleanCountry && cleanCountry !== 'custom') {
    if (!cleanPhone.startsWith(cleanCountry)) {
      if (cleanCountry === '880' && cleanPhone.startsWith('0')) {
        cleanPhone = cleanPhone.substring(1);
      }
      cleanPhone = cleanCountry + cleanPhone;
    }
  } else {
    if (cleanPhone.length === 10 && /^[6-9]/.test(cleanPhone)) {
      cleanPhone = '91' + cleanPhone;
      logger.info(`Auto-detected Indian mobile number: formatted to +${cleanPhone}`);
    } else if (cleanPhone.length === 11 && cleanPhone.startsWith('01')) {
      cleanPhone = '880' + cleanPhone.substring(1);
      logger.info(`Auto-detected Bangladesh mobile number: formatted to +${cleanPhone}`);
    }
  }

  return cleanPhone;
}

exports.getAccountByIdApi = (req, res) => {
  try {
    const sessionId = req.params.sessionId || req.query.sessionId || req.query.slot;
    const statusInfo = baileysService.getStatus(sessionId);
    return res.json({
      success: true,
      data: statusInfo
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.getQrApi = (req, res) => {
  try {
    const sessionId = req.params.sessionId || req.query.sessionId || req.query.slot || 'account_1';
    const format = String(req.query.format || 'json').toLowerCase();
    const statusInfo = baileysService.getStatus(sessionId);

    if (format === 'png' || format === 'image') {
      if (!statusInfo.qrDataUrl) {
        return res.status(404).json({
          success: false,
          connected: statusInfo.connected,
          status: statusInfo.status,
          error: statusInfo.connected
            ? `${statusInfo.label} is already connected. No QR code needed.`
            : `No active QR code for ${statusInfo.label}. Call POST /api/whatsapp/link/qr first.`
        });
      }
      const base64 = statusInfo.qrDataUrl.replace(/^data:image\/png;base64,/, '');
      const imgBuffer = Buffer.from(base64, 'base64');
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(imgBuffer);
    }

    return res.json({
      success: true,
      sessionId: statusInfo.sessionId,
      slot: statusInfo.slot,
      label: statusInfo.label,
      status: statusInfo.status,
      connected: statusInfo.connected,
      qrReady: Boolean(statusInfo.qrDataUrl),
      qrCode: statusInfo.qrCode || null,
      qrDataUrl: statusInfo.qrDataUrl || null,
      qrTimestamp: statusInfo.qrTimestamp || null,
      qrExpirySeconds: statusInfo.qrExpirySeconds || 45,
      accountInfo: statusInfo.accountInfo || null
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.linkWithQrApi = async (req, res) => {
  try {
    const requestedSession = req.body?.sessionId || req.body?.slot || req.query?.sessionId;
    const forceFresh = req.body?.forceFresh !== false;
    const timeoutMs = Math.min(Math.max(parseInt(req.body?.timeoutMs, 10) || 15000, 3000), 30000);

    let sessionId;
    let slot;
    let label;

    if (requestedSession) {
      const target = baileysService.getAccount(requestedSession);
      sessionId = target.sessionId;
      slot = target.slot;
      label = target.label;

      if (target.isConnected() && req.body?.forceFresh !== true) {
        return res.json({
          success: true,
          connected: true,
          sessionId,
          slot,
          label,
          accountInfo: target.accountInfo,
          message: `${label} is already connected.`
        });
      }

      if (forceFresh) {
        baileysService.reconnect(sessionId, true).catch(err => {
          logger.warn(`Headless QR link init warning for ${label}:`, err.message);
        });
      } else if (!target.qrDataUrl) {
        baileysService.initSocket(sessionId, false).catch(err => {
          logger.warn(`Headless QR link socket warning for ${label}:`, err.message);
        });
      }
    } else {
      const started = baileysService.startNewAccountPairing();
      if (!started.success) {
        return res.status(400).json(started);
      }
      sessionId = started.sessionId;
      slot = started.slot;
      label = started.label;
    }

    const waitResult = await baileysService.waitForQr(sessionId, timeoutMs);
    const info = waitResult.status;

    if (waitResult.connected) {
      return res.json({
        success: true,
        connected: true,
        sessionId: info.sessionId,
        slot: info.slot,
        label: info.label,
        accountInfo: info.accountInfo,
        message: `${info.label} connected successfully.`
      });
    }

    if (!waitResult.qrReady) {
      return res.status(202).json({
        success: true,
        connected: false,
        qrReady: false,
        sessionId: info.sessionId,
        slot: info.slot,
        label: info.label,
        status: info.status,
        pollUrl: `/api/whatsapp/qr/${info.sessionId}`,
        imageUrl: `/api/whatsapp/qr/${info.sessionId}?format=png`,
        message: 'Pairing started. QR code is still generating — poll pollUrl shortly.'
      });
    }

    return res.json({
      success: true,
      connected: false,
      qrReady: true,
      sessionId: info.sessionId,
      slot: info.slot,
      label: info.label,
      status: info.status,
      qrCode: info.qrCode,
      qrDataUrl: info.qrDataUrl,
      qrExpirySeconds: info.qrExpirySeconds || 45,
      pollUrl: `/api/whatsapp/accounts/${info.sessionId}`,
      imageUrl: `/api/whatsapp/qr/${info.sessionId}?format=png`,
      message: 'Scan qrDataUrl in WhatsApp > Linked Devices > Link a Device.'
    });
  } catch (err) {
    logger.error('Error in headless QR pairing API:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to initiate QR pairing'
    });
  }
};

exports.linkWithPhoneApi = async (req, res) => {
  try {
    const { phoneNumber, countryCode } = req.body || {};
    const requestedSession = req.body?.sessionId || req.body?.slot;

    if (!phoneNumber) {
      return res.status(400).json({
        success: false,
        error: 'phoneNumber is required (e.g. "+919876543210" or "8801712345678").'
      });
    }

    const cleanPhone = normalizePhoneInput(phoneNumber, countryCode);
    if (cleanPhone.length < 8 || cleanPhone.length > 15) {
      return res.status(400).json({
        success: false,
        error: `Invalid phone number length (${cleanPhone.length} digits). Please enter a valid international mobile number.`
      });
    }

    let sessionId;
    let slot;
    let label;

    if (requestedSession) {
      const target = baileysService.getAccount(requestedSession);
      sessionId = target.sessionId;
      slot = target.slot;
      label = target.label;
    } else {
      const started = baileysService.startNewAccountPairing();
      if (!started.success) {
        return res.status(400).json(started);
      }
      sessionId = started.sessionId;
      slot = started.slot;
      label = started.label;
    }

    const result = await baileysService.requestPairingCode(sessionId, cleanPhone);
    return res.json({
      ...result,
      sessionId,
      slot,
      label,
      pollUrl: `/api/whatsapp/accounts/${sessionId}`,
      expiresInSeconds: 120
    });
  } catch (err) {
    logger.error('Error in headless phone pairing API:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to generate pairing code from WhatsApp'
    });
  }
};

exports.requestPairingCodeApi = async (req, res) => {
  try {
    const { sessionId, phoneNumber, countryCode } = req.body;
    if (!phoneNumber) {
      return res.status(400).json({
        success: false,
        error: 'Please enter your WhatsApp phone number.'
      });
    }

    const cleanPhone = normalizePhoneInput(phoneNumber, countryCode);

    if (cleanPhone.length < 8 || cleanPhone.length > 15) {
      return res.status(400).json({
        success: false,
        error: `Invalid phone number length (${cleanPhone.length} digits). Please enter a valid international mobile number.`
      });
    }

    const targetSessionId = sessionId || 'account_1';
    const result = await baileysService.requestPairingCode(targetSessionId, cleanPhone);
    return res.json(result);
  } catch (err) {
    logger.error('Error requesting pairing code:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to generate pairing code from WhatsApp'
    });
  }
};

exports.cancelPairingApi = async (req, res) => {
  try {
    const sessionId = req.params?.sessionId || req.body?.sessionId || req.body?.slot;
    if (sessionId) {
      await baileysService.cancelPairing(sessionId);
    }
    return res.json({ success: true, message: 'Pairing cancelled' });
  } catch (err) {
    logger.error('Error cancelling pairing:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to cancel pairing'
    });
  }
};

exports.addAccountApi = (req, res) => {
  try {
    const result = baileysService.addAccountSlot();
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err) {
    logger.error('Error adding WhatsApp account slot:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to add account'
    });
  }
};

exports.removeAccountApi = async (req, res) => {
  try {
    const sessionId = req.params?.sessionId || req.body?.sessionId || req.body?.slot;
    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'sessionId is required' });
    }
    const result = await baileysService.removeAccountSlot(sessionId);
    return res.json(result);
  } catch (err) {
    logger.error('Error removing WhatsApp account slot:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to remove account'
    });
  }
};

exports.reconnectApi = async (req, res) => {
  try {
    const sessionId = req.body.sessionId || req.body.slot || 'account_1';
    logger.info(`User requested WhatsApp reconnection for [${sessionId}]. Purging old session and initializing fresh...`);
    const result = await baileysService.reconnect(sessionId, true);
    return res.json({
      success: true,
      data: result,
      message: `Reconnection initiated with fresh session for ${result.label}`
    });
  } catch (err) {
    logger.error('Error reconnecting WhatsApp:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to reconnect WhatsApp'
    });
  }
};

exports.initConnect = async (req, res) => {
  try {
    const sessionId = req.body.sessionId || req.body.slot || 'account_1';
    const forceFresh = req.body.forceFresh === true;
    logger.info(`User requested WhatsApp connection initialization for [${sessionId}] (forceFresh=${forceFresh})`);
    const result = forceFresh
      ? await baileysService.reconnect(sessionId, true)
      : await baileysService.initSocket(sessionId, false);
    return res.json({
      success: true,
      data: result,
      message: `Connection initialization triggered for ${result.label}`
    });
  } catch (err) {
    logger.error('Error initializing WhatsApp connection:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to start WhatsApp connection'
    });
  }
};

exports.disconnect = async (req, res) => {
  try {
    const sessionId = req.body.sessionId || req.body.slot || 'account_1';
    const logout = req.body.logout !== false; // default true
    logger.info(`User requested WhatsApp disconnect for [${sessionId}] (logout=${logout})`);
    const result = await baileysService.disconnect(sessionId, logout);
    return res.json({
      success: result.success,
      message: result.message || 'Disconnected successfully',
      data: baileysService.getStatus(sessionId),
      accounts: baileysService.getAllAccounts()
    });
  } catch (err) {
    logger.error('Error during WhatsApp disconnect:', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to disconnect WhatsApp'
    });
  }
};
