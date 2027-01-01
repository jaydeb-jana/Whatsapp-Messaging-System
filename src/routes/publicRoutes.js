const express = require('express');
const router = express.Router();
const publicController = require('../controllers/publicController');

router.get('/health', (req, res) => {
  const mongoose = require('mongoose');
  const baileysService = require('../services/whatsapp/baileysService');
  const connectedAccounts = baileysService.getConnectedAccounts().length;
  const totalLinked = baileysService.getAddedAccounts().length;
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    dbConnected: mongoose.connection.readyState === 1,
    restoring: Boolean(baileysService.isRestoring),
    connectedAccounts,
    totalLinked,
    timestamp: new Date().toISOString()
  });
});

router.get('/', publicController.renderHome);
router.get('/privacy', publicController.renderPrivacy);
router.get('/terms', publicController.renderTerms);
router.get('/security', publicController.renderSecurity);
router.get('/portal', publicController.redirectPortal);
router.get('/robots.txt', publicController.robotsTxt);

module.exports = router;
