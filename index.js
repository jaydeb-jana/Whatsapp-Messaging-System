/**
 * Standalone Headless WhatsApp API Client & Interactive Test Console
 * ------------------------------------------------------------------
 * Single-file Node.js client (zero external dependencies).
 * Talks 100% through the WhatsApp Messaging System Headless REST API.
 *
 * Run:
 *   node index.js
 * Open:
 *   http://localhost:5000
 */

const http = require('http');

const CLIENT_PORT = parseInt(process.env.CLIENT_PORT || '5000', 10);
const DEFAULT_API_BASE = process.env.API_BASE_URL || 'http://localhost:4000';
const DEFAULT_API_PIN = process.env.API_PIN || '123456';

const HTML = /* html */ `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>WhatsApp API Client Console</title>
  <style>
    :root {
      --bg: #f1f5f9;
      --surface: #ffffff;
      --surface-alt: #f8fafc;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --primary: #059669;
      --primary-hover: #047857;
      --primary-soft: rgba(5, 150, 105, 0.12);
      --danger: #dc2626;
      --danger-soft: rgba(220, 38, 38, 0.12);
      --warn: #d97706;
      --warn-soft: rgba(217, 119, 6, 0.12);
      --info: #0284c7;
      --info-soft: rgba(2, 132, 199, 0.12);
      --shadow: 0 10px 28px -12px rgba(15, 23, 42, 0.16);
      --radius: 14px;
    }
    html[data-theme="dark"] {
      --bg: #0b1120;
      --surface: #111827;
      --surface-alt: #1e293b;
      --border: #263449;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --primary: #10b981;
      --primary-hover: #059669;
      --primary-soft: rgba(16, 185, 129, 0.16);
      --danger-soft: rgba(239, 68, 68, 0.18);
      --warn-soft: rgba(245, 158, 11, 0.18);
      --info-soft: rgba(14, 165, 233, 0.18);
      --shadow: 0 14px 34px -12px rgba(0, 0, 0, 0.6);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
    }
    a, a *, button, button *, [role="button"], [onclick], select, summary, label[for],
    input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"], input[type="file"] {
      cursor: pointer;
    }
    button:disabled, [disabled] { cursor: not-allowed; }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 0.85rem 1.25rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.85rem;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      font-weight: 800;
      font-size: 1.05rem;
    }
    .brand-badge {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: var(--primary);
      color: #fff;
      display: grid;
      place-items: center;
      font-size: 1rem;
    }
    .config-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .container {
      max-width: 1320px;
      margin: 0 auto;
      padding: 1.25rem;
      display: grid;
      gap: 1.25rem;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 0.9rem;
    }
    .kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1rem 1.15rem;
      box-shadow: var(--shadow);
    }
    .kpi-label {
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      font-weight: 700;
    }
    .kpi-value {
      font-size: 1.5rem;
      font-weight: 800;
      margin-top: 0.25rem;
    }
    .main-grid {
      display: grid;
      grid-template-columns: 1.1fr 0.9fr;
      gap: 1.25rem;
    }
    @media (max-width: 980px) {
      .main-grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1.2rem;
      box-shadow: var(--shadow);
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      margin-bottom: 1rem;
    }
    .card-title {
      font-size: 1rem;
      font-weight: 800;
      margin: 0;
    }
    .card-sub {
      font-size: 0.78rem;
      color: var(--muted);
      margin: 0.15rem 0 0;
    }
    input, select, textarea {
      background: var(--surface-alt);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 0.56rem 0.75rem;
      font-size: 0.86rem;
      outline: none;
      font-family: inherit;
    }
    input:focus, select:focus, textarea:focus {
      border-color: var(--primary);
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      border: 1px solid transparent;
      border-radius: 10px;
      padding: 0.55rem 0.9rem;
      font-size: 0.82rem;
      font-weight: 700;
      cursor: pointer;
      transition: 0.15s ease;
      background: var(--surface-alt);
      color: var(--text);
      border-color: var(--border);
    }
    .btn:hover { opacity: 0.92; }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: var(--primary); color: #fff; border-color: var(--primary); }
    .btn-primary:hover { background: var(--primary-hover); }
    .btn-danger { background: var(--danger-soft); color: var(--danger); border-color: rgba(220,38,38,0.28); }
    .btn-warn { background: var(--warn-soft); color: var(--warn); border-color: rgba(217,119,6,0.28); }
    .btn-info { background: var(--info-soft); color: var(--info); border-color: rgba(2,132,199,0.28); }
    .btn-sm { padding: 0.36rem 0.65rem; font-size: 0.75rem; border-radius: 8px; }
    .accounts-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
      gap: 0.85rem;
    }
    .acc-card {
      background: var(--surface-alt);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 0.9rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .acc-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--muted);
    }
    .dot.connected { background: #10b981; box-shadow: 0 0 0 4px rgba(16,185,129,0.2); }
    .dot.disconnected { background: #ef4444; }
    .dot.connecting, .dot.reconnecting { background: #f59e0b; }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 0.18rem 0.5rem;
      border-radius: 999px;
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .pill.ok { background: var(--primary-soft); color: var(--primary); border-color: transparent; }
    .pill.err { background: var(--danger-soft); color: var(--danger); border-color: transparent; }
    .acc-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: 0.2rem;
    }
    .field { display: flex; flex-direction: column; gap: 0.32rem; margin-bottom: 0.75rem; }
    .field label { font-size: 0.78rem; font-weight: 700; color: var(--muted); }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    @media (max-width: 600px) { .row-2 { grid-template-columns: 1fr; } }
    .chat-layout {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 0.9rem;
      min-height: 310px;
    }
    @media (max-width: 720px) { .chat-layout { grid-template-columns: 1fr; } }
    .conv-list {
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-alt);
      overflow-y: auto;
      max-height: 360px;
    }
    .conv-item {
      width: 100%;
      border: none;
      border-bottom: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      padding: 0.75rem 0.85rem;
      text-align: left;
      cursor: pointer;
    }
    .conv-item:hover, .conv-item.active { background: var(--primary-soft); }
    .thread-box {
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface-alt);
      padding: 0.9rem;
      overflow-y: auto;
      max-height: 360px;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }
    .bubble {
      align-self: flex-end;
      background: var(--primary-soft);
      border: 1px solid rgba(16,185,129,0.28);
      border-radius: 12px 12px 2px 12px;
      padding: 0.6rem 0.85rem;
      max-width: 82%;
      font-size: 0.84rem;
    }
    .bubble-meta {
      font-size: 0.69rem;
      color: var(--muted);
      margin-top: 0.3rem;
      text-align: right;
    }
    .log-box {
      background: #090e17;
      color: #e2e8f0;
      border-radius: 12px;
      padding: 0.9rem;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.77rem;
      max-height: 280px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(4px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 1rem;
    }
    .modal {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 18px;
      max-width: 460px;
      width: 100%;
      padding: 1.4rem;
      box-shadow: var(--shadow);
      position: relative;
      text-align: center;
    }
    .modal-close {
      position: absolute;
      top: 0.95rem;
      right: 0.95rem;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 1px solid var(--border);
      background: var(--surface-alt);
      color: var(--text);
      cursor: pointer;
      font-size: 1.1rem;
    }
    .qr-box {
      width: 248px;
      height: 248px;
      margin: 0.9rem auto;
      background: #fff;
      border-radius: 14px;
      border: 1px solid var(--border);
      display: grid;
      place-items: center;
      padding: 10px;
    }
    .qr-box img { width: 100%; height: 100%; object-fit: contain; }
    .pair-code {
      font-family: ui-monospace, Menlo, monospace;
      font-size: 1.85rem;
      font-weight: 800;
      letter-spacing: 0.16em;
      color: var(--primary);
      background: var(--primary-soft);
      padding: 0.7rem 1rem;
      border-radius: 12px;
      margin: 0.9rem 0;
    }
    .spinner {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      border: 3px solid var(--border);
      border-top-color: var(--primary);
      animation: spin 0.9s linear infinite;
      margin: 0.6rem auto;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.4rem;
      background: var(--surface-alt);
      padding: 0.3rem;
      border-radius: 10px;
      border: 1px solid var(--border);
      margin-bottom: 1rem;
    }
    .tab-btn {
      border: none;
      border-radius: 8px;
      padding: 0.5rem;
      font-weight: 700;
      font-size: 0.82rem;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    .tab-btn.active {
      background: var(--surface);
      color: var(--primary);
      box-shadow: 0 2px 6px rgba(15,23,42,0.08);
    }
    #toast-root {
      position: fixed;
      top: 1rem;
      right: 1rem;
      z-index: 100;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-width: 340px;
    }
    .toast {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 4px solid var(--primary);
      border-radius: 10px;
      padding: 0.7rem 0.9rem;
      box-shadow: var(--shadow);
      font-size: 0.82rem;
      font-weight: 600;
    }
    .toast.error { border-left-color: var(--danger); }
    .toast.warn { border-left-color: var(--warn); }
    .toast.info { border-left-color: var(--info); }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <div class="brand-badge">W</div>
      <div>
        <div>WhatsApp Headless API Client</div>
        <div style="font-size:0.72rem;font-weight:500;color:var(--muted);">Full Control via REST API — No Dashboard Needed</div>
      </div>
    </div>

    <div class="config-bar">
      <input id="api-base" type="text" value="${DEFAULT_API_BASE}" placeholder="http://localhost:4000" style="width:220px;" title="API Server Base URL" />
      <input id="api-pin" type="password" value="${DEFAULT_API_PIN}" placeholder="API PIN" style="width:110px;" title="x-api-pin value" />
      <button type="button" class="btn btn-primary btn-sm" onclick="refreshAll()">Sync All</button>
      <button type="button" class="btn btn-sm" onclick="toggleTheme()" id="theme-btn">Dark</button>
    </div>
  </header>

  <main class="container">
    <!-- KPI Strip -->
    <section class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Connected Accounts</div>
        <div class="kpi-value" id="kpi-connected">0</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Saved / Visible Slots</div>
        <div class="kpi-value" id="kpi-added">0</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Server Safe Capacity</div>
        <div class="kpi-value" id="kpi-capacity">—</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Messages Sent</div>
        <div class="kpi-value" id="kpi-sent">0</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Failed Messages</div>
        <div class="kpi-value" id="kpi-failed">0</div>
      </div>
    </section>

    <section class="main-grid">
      <!-- Accounts & Linking -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">WhatsApp Accounts</h2>
            <p class="card-sub">Link via QR Code or 8-digit Phone Number, reconnect, disconnect, or delete permanently.</p>
          </div>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="client-random-toggle" onclick="toggleRandomSendApi()">Random Send: OFF</button>
            <button type="button" class="btn btn-sm" onclick="fetchLinkedCodes()">Get Linked Codes</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="openLinkModal('qr')">+ Link via QR</button>
            <button type="button" class="btn btn-info btn-sm" onclick="openLinkModal('phone')">+ Link via Phone</button>
          </div>
        </div>
        <div id="accounts-grid" class="accounts-grid">
          <div style="color:var(--muted);font-size:0.84rem;">Loading accounts...</div>
        </div>
      </div>

      <!-- Send Message & Media Tester -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Send Message &amp; Media</h2>
            <p class="card-sub">Send text, image, video, audio, or any file strictly as document.</p>
          </div>
        </div>
        <form id="send-form">
          <div class="row-2">
            <div class="field">
              <label for="send-account">Sender Account</label>
              <select id="send-account" required></select>
            </div>
            <div class="field">
              <label for="send-recipient">Recipient Number</label>
              <input id="send-recipient" type="text" placeholder="+919876543210" required />
            </div>
          </div>

          <div class="row-2">
            <div class="field">
              <label for="send-type">Message Type</label>
              <select id="send-type" onchange="updateFileAccept()">
                <option value="text">Text</option>
                <option value="image">Image (photos only)</option>
                <option value="video">Video (videos only)</option>
                <option value="audio">Audio (audio only)</option>
                <option value="document">Document (any file as document)</option>
              </select>
            </div>
            <div class="field">
              <label for="send-filename">Custom Filename (optional)</label>
              <input id="send-filename" type="text" placeholder="Invoice_2026.pdf" />
            </div>
          </div>

          <div class="field" id="file-field" style="display:none;">
            <label for="send-file">Attachment File</label>
            <input id="send-file" type="file" />
          </div>

          <div class="field">
            <label for="send-text">Message / Caption</label>
            <textarea id="send-text" rows="3" placeholder="Type message in English, Bengali, or with emoji..."></textarea>
          </div>

          <button type="submit" class="btn btn-primary" id="send-btn" style="width:100%;">Send via REST API</button>
        </form>
      </div>
    </section>

    <!-- Conversations & Thread Viewer -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">API &amp; Client Conversations</h2>
          <p class="card-sub">Only messages sent through the API or web interface appear here (no mobile chats synced).</p>
        </div>
        <button type="button" class="btn btn-sm" onclick="loadConversations()">Refresh Chats</button>
      </div>
      <div class="chat-layout">
        <div class="conv-list" id="conv-list">
          <div style="padding:1rem;color:var(--muted);font-size:0.82rem;">No conversations yet.</div>
        </div>
        <div class="thread-box" id="thread-box">
          <div style="color:var(--muted);font-size:0.84rem;">Select a conversation on the left to inspect all messages.</div>
        </div>
      </div>
    </section>

    <!-- Live API Inspector -->
    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Live API Inspector</h2>
          <p class="card-sub">Every request and JSON response made by this client appears below for easy testing.</p>
        </div>
        <button type="button" class="btn btn-sm" onclick="clearLog()">Clear Log</button>
      </div>
      <div class="log-box" id="api-log">Ready. Click any action above to inspect the live REST API response...</div>
    </section>
  </main>

  <!-- Link Modal (QR Code / Phone Number) -->
  <div class="modal-backdrop" id="link-modal">
    <div class="modal">
      <button type="button" class="modal-close" onclick="closeLinkModal()">&times;</button>
      <h3 style="margin:0 0 0.25rem;" id="link-modal-title">Link WhatsApp Account</h3>
      <p style="margin:0 0 0.9rem;font-size:0.8rem;color:var(--muted);" id="link-modal-sub">Connect directly using the Headless REST API.</p>

      <div class="tabs">
        <button type="button" class="tab-btn active" id="tab-qr" onclick="switchLinkTab('qr')">QR Code</button>
        <button type="button" class="tab-btn" id="tab-phone" onclick="switchLinkTab('phone')">Phone Number</button>
      </div>

      <div id="pane-qr">
        <div class="qr-box" id="qr-box">
          <div>
            <div class="spinner"></div>
            <div style="font-size:0.78rem;color:#475569;">Requesting live QR...</div>
          </div>
        </div>
        <div style="font-size:0.78rem;color:var(--muted);" id="qr-status-text">Initializing session...</div>
        <div style="margin-top:0.8rem;display:flex;justify-content:center;gap:0.5rem;">
          <button type="button" class="btn btn-primary btn-sm" onclick="startQrLink()">Generate Fresh QR</button>
        </div>
      </div>

      <div id="pane-phone" style="display:none;text-align:left;">
        <div class="row-2">
          <div class="field">
            <label for="link-country">Country Code</label>
            <select id="link-country">
              <option value="91">India (+91)</option>
              <option value="880">Bangladesh (+880)</option>
              <option value="92">Pakistan (+92)</option>
              <option value="971">UAE (+971)</option>
              <option value="1">US / Canada (+1)</option>
              <option value="44">UK (+44)</option>
              <option value="custom">Custom</option>
            </select>
          </div>
          <div class="field">
            <label for="link-phone">Phone Number</label>
            <input id="link-phone" type="tel" placeholder="9876543210" />
          </div>
        </div>
        <button type="button" class="btn btn-primary" style="width:100%;" onclick="startPhoneLink()" id="btn-get-code">Get 8-Digit Pairing Code</button>
        <div id="pair-code-wrap" style="display:none;text-align:center;">
          <div class="pair-code" id="pair-code-value">---- ----</div>
          <div style="font-size:0.78rem;color:var(--muted);" id="phone-status-text">Enter this code on WhatsApp &gt; Linked Devices &gt; Link with phone number instead.</div>
        </div>
      </div>
    </div>
  </div>

  <!-- Custom Confirm Modal (Zero browser native confirm/alert/prompt) -->
  <div class="modal-backdrop" id="confirm-modal">
    <div class="modal" style="max-width:400px;">
      <h3 style="margin:0 0 0.45rem;" id="confirm-title">Confirm Action</h3>
      <p style="margin:0 0 1.2rem;font-size:0.86rem;color:var(--muted);" id="confirm-message"></p>
      <div style="display:flex;justify-content:center;gap:0.6rem;">
        <button type="button" class="btn" id="confirm-cancel">Cancel</button>
        <button type="button" class="btn btn-danger" id="confirm-ok">Confirm</button>
      </div>
    </div>
  </div>

  <div id="toast-root"></div>

  <script>
    let activePollTimer = null;
    let activePairingSession = null;
    let activeRecipient = null;
    let linkTargetSession = null;

    const apiBaseInput = document.getElementById('api-base');
    const apiPinInput = document.getElementById('api-pin');

    // Persist API config locally in this browser
    const savedBase = localStorage.getItem('wa_client_base');
    const savedPin = localStorage.getItem('wa_client_pin');
    const savedTheme = localStorage.getItem('wa_client_theme') || 'light';
    if (savedBase) apiBaseInput.value = savedBase;
    if (savedPin) apiPinInput.value = savedPin;
    document.documentElement.setAttribute('data-theme', savedTheme);
    document.getElementById('theme-btn').textContent = savedTheme === 'dark' ? 'Light' : 'Dark';

    function getBase() {
      const val = apiBaseInput.value.trim().replace(/\\/+$/, '');
      localStorage.setItem('wa_client_base', val);
      return val;
    }
    function getPin() {
      const val = apiPinInput.value.trim();
      localStorage.setItem('wa_client_pin', val);
      return val;
    }

    function toggleTheme() {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('wa_client_theme', next);
      document.getElementById('theme-btn').textContent = next === 'dark' ? 'Light' : 'Dark';
    }

    function showToast(message, type = 'success') {
      const root = document.getElementById('toast-root');
      const el = document.createElement('div');
      el.className = 'toast ' + type;
      el.textContent = message;
      root.appendChild(el);
      setTimeout(() => el.remove(), 3800);
    }

    function showConfirm(title, message, okText = 'Confirm') {
      return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        const okBtn = document.getElementById('confirm-ok');
        const cancelBtn = document.getElementById('confirm-cancel');
        okBtn.textContent = okText;
        modal.style.display = 'flex';
        const done = (val) => {
          modal.style.display = 'none';
          okBtn.onclick = null;
          cancelBtn.onclick = null;
          resolve(val);
        };
        okBtn.onclick = () => done(true);
        cancelBtn.onclick = () => done(false);
      });
    }

    function logApi(method, path, status, payload) {
      const log = document.getElementById('api-log');
      const time = new Date().toLocaleTimeString();
      const entry = '[' + time + '] ' + method + ' ' + path + ' -> HTTP ' + status + '\\n' + JSON.stringify(payload, null, 2) + '\\n\\n';
      log.textContent = entry + log.textContent.slice(0, 12000);
    }

    function clearLog() {
      document.getElementById('api-log').textContent = 'Log cleared.';
    }

    async function apiFetch(method, path, body = null, isFormData = false) {
      const headers = { 'x-api-pin': getPin() };
      if (!isFormData && body !== null) headers['Content-Type'] = 'application/json';
      const url = getBase() + path;
      const res = await fetch(url, {
        method,
        headers,
        body: isFormData ? body : (body !== null ? JSON.stringify(body) : undefined)
      });
      const data = await res.json().catch(() => ({ success: false, error: 'Non-JSON response' }));
      logApi(method, path, res.status, data);
      return { ok: res.ok, status: res.status, data };
    }

    function escapeHtml(str) {
      return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    async function loadAccounts() {
      const { ok, data } = await apiFetch('GET', '/api/whatsapp/accounts');
      if (!ok || !data.success) {
        showToast(data.error || 'Failed to load accounts', 'error');
        return;
      }
      document.getElementById('kpi-connected').textContent = data.connectedCount || 0;
      document.getElementById('kpi-added').textContent = data.addedCount || 0;
      document.getElementById('kpi-capacity').textContent = data.maxAccounts ? (data.maxAccounts + ' Safe') : '—';

      const grid = document.getElementById('accounts-grid');
      const senderSelect = document.getElementById('send-account');
      const added = data.addedAccounts || [];

      senderSelect.innerHTML = added.length
        ? '<option value="random">Random Sender (Auto-Pick Connected)</option>' +
          added.map((a) => '<option value="' + escapeHtml(a.sessionId) + '">Slot #' + a.slot + ' — ' + escapeHtml(a.accountInfo ? a.accountInfo.formattedPhone : a.status) + '</option>').join('')
        : '<option value="">No accounts linked</option>';

      if (!added.length) {
        grid.innerHTML = '<div style="color:var(--muted);font-size:0.84rem;grid-column:1/-1;">No WhatsApp accounts linked yet. Click <strong>+ Link via QR</strong> or <strong>+ Link via Phone</strong> to pair one via API.</div>';
        return;
      }

      grid.innerHTML = added.map((acc) => {
        const isLoggedOut = acc.disconnectReason && acc.disconnectReason.toLowerCase().includes('logged out');
        const label = acc.connected
          ? (acc.accountInfo ? (acc.accountInfo.formattedPhone || acc.accountInfo.name) : 'Connected')
          : (isLoggedOut ? 'Logged out' : acc.status);
        const pillClass = acc.connected ? 'ok' : (acc.status === 'disconnected' ? 'err' : '');
        return \`
          <div class="acc-card">
            <div class="acc-top">
              <strong>Slot #\${acc.slot} <span style="color:var(--muted);font-weight:500;font-size:0.75rem;">(\${escapeHtml(acc.sessionId)})</span></strong>
              <span class="dot \${escapeHtml(acc.status)}"></span>
            </div>
            <div style="font-size:0.86rem;font-weight:700;color:\${acc.connected ? 'var(--primary)' : (acc.status === 'disconnected' ? 'var(--danger)' : 'var(--text)')};">
              \${escapeHtml(label)}
            </div>
            <div><span class="pill \${pillClass}">\${escapeHtml(isLoggedOut ? 'LOGGED OUT' : acc.status)}</span></div>
            <div class="acc-actions">
              <button type="button" class="btn btn-info btn-sm" onclick="openReconnect('\${escapeHtml(acc.sessionId)}', \${acc.slot})">Reconnect</button>
              \${acc.connected ? \`<button type="button" class="btn btn-warn btn-sm" onclick="disconnectAccount('\${escapeHtml(acc.sessionId)}', \${acc.slot})">Disconnect</button>\` : ''}
              <button type="button" class="btn btn-danger btn-sm" onclick="deleteAccount('\${escapeHtml(acc.sessionId)}', \${acc.slot})">Delete</button>
            </div>
          </div>
        \`;
      }).join('');
    }

    async function loadStats() {
      const { ok, data } = await apiFetch('GET', '/api/stats');
      if (ok && data.success && data.data) {
        document.getElementById('kpi-sent').textContent = data.data.sent ?? data.data.totalSent ?? 0;
        document.getElementById('kpi-failed').textContent = data.data.failed ?? data.data.totalFailed ?? 0;
      }
    }

    async function loadConversations() {
      const { ok, data } = await apiFetch('GET', '/api/messages/conversations');
      if (!ok || !data.success) return;
      const list = document.getElementById('conv-list');
      const convs = data.conversations || [];
      if (!convs.length) {
        list.innerHTML = '<div style="padding:1rem;color:var(--muted);font-size:0.82rem;">No API/client conversations found yet.</div>';
        return;
      }
      list.innerHTML = convs.map((c) => \`
        <button type="button" class="conv-item \${activeRecipient === c.recipient ? 'active' : ''}" onclick="openConversation('\${escapeHtml(c.recipient)}')">
          <div style="display:flex;justify-content:space-between;gap:0.4rem;">
            <strong style="font-size:0.84rem;">\${escapeHtml(c.recipient)}</strong>
            <span style="font-size:0.7rem;color:var(--muted);">\${c.messageCount} msgs</span>
          </div>
          <div style="font-size:0.76rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:0.2rem;">
            \${escapeHtml(c.lastMessage || c.lastFileName || c.lastType || '')}
          </div>
        </button>
      \`).join('');
    }

    async function openConversation(recipient) {
      activeRecipient = recipient;
      const box = document.getElementById('thread-box');
      box.innerHTML = '<div style="color:var(--muted);font-size:0.82rem;">Loading thread...</div>';
      const { ok, data } = await apiFetch('GET', '/api/messages/conversation/' + encodeURIComponent(recipient));
      if (!ok || !data.success) return;
      const msgs = data.messages || [];
      if (!msgs.length) {
        box.innerHTML = '<div style="color:var(--muted);font-size:0.82rem;">No messages in this thread.</div>';
        return;
      }
      box.innerHTML = msgs.map((m) => \`
        <div class="bubble">
          <div style="font-size:0.68rem;font-weight:700;color:var(--primary);margin-bottom:0.2rem;">\${escapeHtml((m.messageType || 'text').toUpperCase())} &bull; \${escapeHtml(m.senderSessionId || '')}</div>
          \${m.fileName ? \`<div style="font-weight:600;margin-bottom:0.2rem;">📎 \${escapeHtml(m.fileName)}</div>\` : ''}
          \${m.content ? \`<div>\${escapeHtml(m.content).replace(/\\n/g, '<br>')}</div>\` : ''}
          <div class="bubble-meta">\${escapeHtml(new Date(m.createdAt).toLocaleString())} &bull; \${escapeHtml((m.status || '').toUpperCase())}</div>
        </div>
      \`).join('');
      box.scrollTop = box.scrollHeight;
      loadConversations();
    }

    function updateFileAccept() {
      const type = document.getElementById('send-type').value;
      const field = document.getElementById('file-field');
      const input = document.getElementById('send-file');
      input.value = '';
      if (type === 'text') {
        field.style.display = 'none';
      } else {
        field.style.display = 'flex';
        input.accept = type === 'image' ? 'image/*' : type === 'video' ? 'video/*' : type === 'audio' ? 'audio/*' : '';
      }
    }

    document.getElementById('send-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const senderAccount = document.getElementById('send-account').value;
      const recipient = document.getElementById('send-recipient').value.trim();
      const messageType = document.getElementById('send-type').value;
      const content = document.getElementById('send-text').value.trim();
      const customFileName = document.getElementById('send-filename').value.trim();
      const file = document.getElementById('send-file').files[0];

      if (!senderAccount) return showToast('Link a WhatsApp account first.', 'warn');
      if (messageType !== 'text' && !file) return showToast('Please select a file for ' + messageType + '.', 'warn');
      if (messageType === 'text' && !content) return showToast('Please enter a message.', 'warn');

      const btn = document.getElementById('send-btn');
      btn.disabled = true;
      try {
        const fd = new FormData();
        fd.append('senderAccount', senderAccount);
        fd.append('recipient', recipient);
        fd.append('messageType', messageType);
        if (content) fd.append('content', content);
        if (customFileName) fd.append('customFileName', customFileName);
        if (file) fd.append('file', file);

        const { ok, data } = await apiFetch('POST', '/api/messages/send', fd, true);
        if (!ok || !data.success) {
          showToast(data.error || 'Failed to send message', 'error');
        } else {
          showToast('Message sent successfully!', 'success');
          document.getElementById('send-text').value = '';
          document.getElementById('send-file').value = '';
          await loadStats();
          await loadConversations();
          if (data.data && data.data.recipient) await openConversation(data.data.recipient);
        }
      } finally {
        btn.disabled = false;
      }
    });

    function switchLinkTab(tab) {
      document.getElementById('tab-qr').classList.toggle('active', tab === 'qr');
      document.getElementById('tab-phone').classList.toggle('active', tab === 'phone');
      document.getElementById('pane-qr').style.display = tab === 'qr' ? 'block' : 'none';
      document.getElementById('pane-phone').style.display = tab === 'phone' ? 'block' : 'none';
    }

    function openLinkModal(tab = 'qr', sessionId = null, slot = null) {
      linkTargetSession = sessionId;
      document.getElementById('link-modal-title').textContent = sessionId ? ('Reconnect Slot #' + slot) : 'Link New WhatsApp Account';
      document.getElementById('pair-code-wrap').style.display = 'none';
      document.getElementById('link-modal').style.display = 'flex';
      switchLinkTab(tab);
      if (tab === 'qr') startQrLink();
    }

    function openReconnect(sessionId, slot) {
      openLinkModal('qr', sessionId, slot);
    }

    function stopPolling() {
      if (activePollTimer) {
        clearInterval(activePollTimer);
        activePollTimer = null;
      }
    }

    async function closeLinkModal() {
      stopPolling();
      document.getElementById('link-modal').style.display = 'none';
      if (activePairingSession && !linkTargetSession) {
        await apiFetch('DELETE', '/api/whatsapp/pairing/' + encodeURIComponent(activePairingSession));
      }
      activePairingSession = null;
      linkTargetSession = null;
    }

    function startStatusPolling(sessionId, statusElId) {
      stopPolling();
      activePollTimer = setInterval(async () => {
        const { ok, data } = await apiFetch('GET', '/api/whatsapp/accounts/' + encodeURIComponent(sessionId));
        if (!ok || !data.success) return;
        const info = data.data;
        const el = document.getElementById(statusElId);
        if (info.connected) {
          stopPolling();
          showToast('Connected: ' + (info.accountInfo?.formattedPhone || info.label), 'success');
          activePairingSession = null;
          linkTargetSession = null;
          document.getElementById('link-modal').style.display = 'none';
          await refreshAll();
        } else if (info.qrDataUrl && statusElId === 'qr-status-text') {
          document.getElementById('qr-box').innerHTML = '<img src="' + info.qrDataUrl + '" alt="WhatsApp QR Code" />';
          if (el) el.textContent = 'Scan this QR code in WhatsApp > Linked Devices (' + info.sessionId + ')';
        } else if (el) {
          el.textContent = 'Waiting for verification... (' + info.status + ')';
        }
      }, 2500);
    }

    async function startQrLink() {
      stopPolling();
      const qrBox = document.getElementById('qr-box');
      const statusText = document.getElementById('qr-status-text');
      qrBox.innerHTML = '<div><div class="spinner"></div><div style="font-size:0.78rem;color:#475569;">Generating live QR...</div></div>';
      statusText.textContent = 'Calling POST /api/whatsapp/link/qr...';

      const payload = linkTargetSession ? { sessionId: linkTargetSession, forceFresh: true } : {};
      const { ok, data } = await apiFetch('POST', '/api/whatsapp/link/qr', payload);
      if (!ok || !data.success) {
        statusText.textContent = data.error || 'Failed to generate QR code.';
        showToast(data.error || 'QR pairing failed', 'error');
        return;
      }

      activePairingSession = data.sessionId;
      if (data.connected) {
        showToast(data.label + ' is already connected!', 'success');
        closeLinkModal();
        refreshAll();
        return;
      }

      if (data.qrDataUrl) {
        qrBox.innerHTML = '<img src="' + data.qrDataUrl + '" alt="WhatsApp QR Code" />';
        statusText.textContent = 'Scan this QR code in WhatsApp > Linked Devices (' + data.sessionId + ')';
      } else {
        statusText.textContent = 'QR still generating — polling automatically...';
      }
      startStatusPolling(data.sessionId, 'qr-status-text');
    }

    async function startPhoneLink() {
      const phone = document.getElementById('link-phone').value.trim();
      const countryCode = document.getElementById('link-country').value;
      if (!phone) return showToast('Enter a valid phone number.', 'warn');

      const btn = document.getElementById('btn-get-code');
      btn.disabled = true;
      try {
        const payload = { phoneNumber: phone, countryCode };
        if (linkTargetSession) payload.sessionId = linkTargetSession;
        const { ok, data } = await apiFetch('POST', '/api/whatsapp/link/phone', payload);
        if (!ok || !data.success) {
          showToast(data.error || 'Failed to get pairing code', 'error');
          return;
        }
        activePairingSession = data.sessionId;
        document.getElementById('pair-code-value').textContent = data.formattedCode || data.code;
        document.getElementById('pair-code-wrap').style.display = 'block';
        document.getElementById('phone-status-text').textContent = 'Enter code on WhatsApp for ' + data.sessionId + ' — waiting for login...';
        showToast('Pairing code generated: ' + (data.formattedCode || data.code), 'success');
        startStatusPolling(data.sessionId, 'phone-status-text');
      } finally {
        btn.disabled = false;
      }
    }

    async function disconnectAccount(sessionId, slot) {
      const yes = await showConfirm('Disconnect Slot #' + slot + '?', 'This will disconnect the WhatsApp session for ' + sessionId + '.', 'Disconnect');
      if (!yes) return;
      const { ok, data } = await apiFetch('POST', '/api/whatsapp/disconnect', { sessionId, logout: true });
      if (ok && data.success) {
        showToast('Account disconnected.', 'info');
        refreshAll();
      } else {
        showToast(data.error || 'Disconnect failed', 'error');
      }
    }

    async function deleteAccount(sessionId, slot) {
      const yes = await showConfirm('Delete Slot #' + slot + ' permanently?', 'This removes ' + sessionId + ' from memory, MongoDB, and disk.', 'Delete Permanently');
      if (!yes) return;
      const { ok, data } = await apiFetch('DELETE', '/api/whatsapp/accounts/' + encodeURIComponent(sessionId));
      if (ok && data.success) {
        showToast('Slot #' + slot + ' permanently deleted.', 'success');
        refreshAll();
      } else {
        showToast(data.error || 'Delete failed', 'error');
      }
    }

    async function loadRandomSendState() {
      const { ok, data } = await apiFetch('GET', '/api/whatsapp/random-send');
      if (ok && data.success) {
        const btn = document.getElementById('client-random-toggle');
        const enabled = Boolean(data.randomSendEnabled);
        btn.textContent = 'Random Send: ' + (enabled ? 'ON' : 'OFF');
        btn.className = enabled ? 'btn btn-primary btn-sm' : 'btn btn-sm';
        btn.dataset.enabled = enabled ? 'true' : 'false';
      }
    }

    async function toggleRandomSendApi() {
      const btn = document.getElementById('client-random-toggle');
      const next = btn.dataset.enabled !== 'true';
      const { ok, data } = await apiFetch('POST', '/api/whatsapp/random-send', { enabled: next });
      if (ok && data.success) {
        const enabled = Boolean(data.randomSendEnabled);
        btn.textContent = 'Random Send: ' + (enabled ? 'ON' : 'OFF');
        btn.className = enabled ? 'btn btn-primary btn-sm' : 'btn btn-sm';
        btn.dataset.enabled = enabled ? 'true' : 'false';
        showToast('Random Send is now ' + (enabled ? 'ON' : 'OFF'), 'success');
      } else {
        showToast(data.error || 'Failed to toggle Random Send', 'error');
      }
    }

    async function fetchLinkedCodes() {
      const { ok, data } = await apiFetch('GET', '/api/whatsapp/linked');
      if (ok && data.success) {
        showToast('Linked: ' + data.totalLinked + ' | Connected: ' + data.totalConnected + ' (see API Inspector)', 'info');
      } else {
        showToast(data.error || 'Failed to fetch linked accounts', 'error');
      }
    }

    async function refreshAll() {
      await Promise.all([loadAccounts(), loadStats(), loadConversations(), loadRandomSendState()]);
    }

    refreshAll();
  </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(HTML);
});

server.listen(CLIENT_PORT, () => {
  console.log('');
  console.log('======================================================');
  console.log('  WhatsApp Headless API Client Console is LIVE!');
  console.log(`  Open:      http://localhost:${CLIENT_PORT}`);
  console.log(`  API Base:  ${DEFAULT_API_BASE}`);
  console.log('======================================================');
  console.log('');
});
