const dashboardController = require('./dashboardController');

function isRequestVerified(req) {
  return Boolean(
    (req.session && req.session.isPinVerified) ||
    (req.signedCookies && req.signedCookies.app_pin_verified === 'true')
  );
}

exports.renderHome = (req, res, next) => {
  if (isRequestVerified(req)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    return dashboardController.renderDashboard(req, res, next);
  }

  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  return res.redirect('/auth/pin');
};

exports.renderPrivacy = (req, res) => {
  return res.render('public/privacy', {
    layout: 'layouts/public',
    title: 'Privacy Policy & Data Handling',
    activePublicPage: 'privacy'
  });
};

exports.renderTerms = (req, res) => {
  return res.render('public/terms', {
    layout: 'layouts/public',
    title: 'Terms of Service & Acceptable Use',
    activePublicPage: 'terms'
  });
};

exports.renderSecurity = (req, res) => {
  return res.render('public/security', {
    layout: 'layouts/public',
    title: 'Security & Trust Center',
    activePublicPage: 'security'
  });
};

exports.redirectPortal = (req, res) => {
  if (isRequestVerified(req)) {
    return res.redirect('/');
  }
  return res.redirect('/auth/pin');
};

exports.robotsTxt = (req, res) => {
  res.type('text/plain');
  res.send(
    [
      'User-agent: *',
      'Disallow: /auth/',
      'Disallow: /api/',
      'Disallow: /whatsapp/',
      'Disallow: /messages/',
      'Disallow: /dashboard',
      'Disallow: /docs',
      'Disallow: /documentation',
      'Disallow: /portal',
      'Allow: /',
      'Allow: /privacy',
      'Allow: /terms',
      'Allow: /security'
    ].join('\n')
  );
};
