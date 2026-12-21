const express = require('express');
const router = express.Router();
const publicController = require('../controllers/publicController');

router.get('/', publicController.renderHome);
router.get('/privacy', publicController.renderPrivacy);
router.get('/terms', publicController.renderTerms);
router.get('/security', publicController.renderSecurity);
router.get('/portal', publicController.redirectPortal);
router.get('/robots.txt', publicController.robotsTxt);

module.exports = router;
