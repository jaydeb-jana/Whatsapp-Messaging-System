/**
 * Live Chat & Send Message Workspace Client Script
 * Zero browser native alert/confirm/prompt dialogs.
 */
(function () {
  let conversations = [];
  let activeRecipient = null;
  let selectedFile = null;
  let selectedMessageType = null;

  const workspace = document.getElementById('chat-workspace');
  const listEl = document.getElementById('chat-conversation-list');
  const countLabel = document.getElementById('chat-count-label');
  const searchInput = document.getElementById('chat-search-input');
  const emptyState = document.getElementById('chat-empty-state');
  const activeView = document.getElementById('chat-active-view');
  const activeTitle = document.getElementById('active-chat-title');
  const activeMeta = document.getElementById('active-chat-meta');
  const activeAvatar = document.getElementById('active-chat-avatar');
  const messagesArea = document.getElementById('chat-messages-area');
  const composerForm = document.getElementById('chat-composer-form');
  const messageInput = document.getElementById('chat-message-input');
  const fileInputs = {
    image: document.getElementById('chat-file-image'),
    video: document.getElementById('chat-file-video'),
    audio: document.getElementById('chat-file-audio'),
    document: document.getElementById('chat-file-document')
  };
  const attachMenu = document.getElementById('chat-attach-menu');
  const attachWrapper = document.getElementById('chat-attach-wrapper');
  const attachmentPreview = document.getElementById('chat-attachment-preview');
  const attachmentName = document.getElementById('chat-attachment-name');
  const attachmentTypeBadge = document.getElementById('chat-attachment-type-badge');
  const senderSelect = document.getElementById('chat-sender-select');
  const sendBtn = document.getElementById('btn-chat-send');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRelativeTime(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { day: '2-digit', month: 'short' });
  }

  function getAvatarText(recipient) {
    const digits = String(recipient || '').replace(/\D/g, '');
    return digits.length >= 2 ? digits.slice(-2) : '#';
  }

  function getPreviewText(conv) {
    if (conv.lastMessage) return conv.lastMessage;
    if (conv.lastFileName) return `[${conv.lastType || 'File'}] ${conv.lastFileName}`;
    return 'No messages yet';
  }

  function renderConversationList() {
    if (!listEl) return;
    if (countLabel) {
      countLabel.textContent = `${conversations.length} ${conversations.length === 1 ? 'conversation' : 'conversations'}`;
    }

    if (conversations.length === 0) {
      listEl.innerHTML = `
        <div class="chat-list-empty">
          <p style="font-weight: 600; color: var(--text-primary); margin-bottom: 0.25rem;">No conversations found</p>
          <p style="font-size: 0.78rem; color: var(--text-muted);">Click <strong>New Chat</strong> to start messaging.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = conversations
      .map((conv) => {
        const isActive = activeRecipient && activeRecipient === conv.recipient;
        const preview = escapeHtml(getPreviewText(conv));
        const statusClass =
          conv.lastStatus === 'sent' ? 'dot-sent' : conv.lastStatus === 'failed' ? 'dot-failed' : 'dot-pending';
        return `
          <button type="button" class="chat-list-item ${isActive ? 'active' : ''}" data-recipient="${escapeHtml(conv.recipient)}">
            <div class="chat-avatar">${escapeHtml(getAvatarText(conv.recipient))}</div>
            <div class="chat-list-item-body">
              <div class="chat-list-item-top">
                <span class="chat-list-recipient" data-sensitive="phone">${escapeHtml(conv.recipient)}</span>
                <span class="chat-list-time">${escapeHtml(formatRelativeTime(conv.lastMessageAt))}</span>
              </div>
              <div class="chat-list-item-bottom">
                <span class="chat-list-preview" data-sensitive="message">${preview}</span>
                <span class="chat-list-badges">
                  <span class="chat-status-dot ${statusClass}" title="${escapeHtml(conv.lastStatus || '')}"></span>
                  ${conv.messageCount > 1 ? `<span class="chat-count-pill">${conv.messageCount}</span>` : ''}
                </span>
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('.chat-list-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = btn.getAttribute('data-recipient');
        if (rec) openConversation(rec);
      });
    });

    if (window.applyPrivacyMasking) window.applyPrivacyMasking();
  }

  async function loadConversations(search = '') {
    try {
      const qs = search ? `?search=${encodeURIComponent(search)}` : '';
      const res = await fetch(`/api/messages/conversations${qs}`);
      const data = await res.json();
      if (!data.success) return;
      conversations = data.conversations || [];

      // Keep active newly started conversation visible even if it has 0 messages
      if (activeRecipient && !conversations.some((c) => c.recipient === activeRecipient)) {
        conversations.unshift({
          recipient: activeRecipient,
          lastMessage: 'New conversation',
          lastStatus: 'queued',
          lastMessageAt: new Date().toISOString(),
          messageCount: 0,
          country: ''
        });
      }

      renderConversationList();
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  }

  function renderMessages(messages) {
    if (!messagesArea) return;
    if (!messages || messages.length === 0) {
      messagesArea.innerHTML = `
        <div class="chat-thread-empty">
          <div style="font-weight: 700; color: var(--text-primary); margin-bottom: 0.25rem;">Start of conversation</div>
          <div style="font-size: 0.82rem; color: var(--text-muted);">Send a text message or attach a file below to begin chatting with this contact.</div>
        </div>
      `;
      return;
    }

    messagesArea.innerHTML = messages
      .map((msg) => {
        const dt = new Date(msg.createdAt);
        const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const dateStr = dt.toLocaleDateString([], { day: '2-digit', month: 'short' });
        const statusLabel =
          msg.status === 'sent'
            ? '<span class="bubble-status sent">SENT ✓</span>'
            : msg.status === 'failed'
            ? `<span class="bubble-status failed" title="${escapeHtml(msg.errorMessage || 'Failed')}">FAILED</span>`
            : `<span class="bubble-status pending">${escapeHtml((msg.status || 'QUEUED').toUpperCase())}</span>`;

        const attachmentHtml = msg.fileName
          ? `<div class="bubble-attachment">
              <svg width="13" height="13" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"/>
              </svg>
              <span>${escapeHtml(msg.fileName)}</span>
              ${msg.fileSize ? `<span style="opacity:0.75;">(${(msg.fileSize / 1024 / 1024).toFixed(2)} MB)</span>` : ''}
            </div>`
          : '';

        const contentHtml = msg.content
          ? `<div class="bubble-text" data-sensitive="message">${escapeHtml(msg.content).replace(/\n/g, '<br>')}</div>`
          : '';

        const errorHtml =
          msg.status === 'failed' && msg.errorMessage
            ? `<div class="bubble-error">${escapeHtml(msg.errorMessage)}</div>`
            : '';

        const slotNum = msg.senderSessionId ? msg.senderSessionId.replace('account_', '') : '1';

        return `
          <div class="chat-bubble-row outgoing">
            <div class="chat-bubble">
              <div class="bubble-sender-tag">Via Slot #${escapeHtml(slotNum)} &bull; ${escapeHtml((msg.messageType || 'text').toUpperCase())}</div>
              ${attachmentHtml}
              ${contentHtml}
              ${errorHtml}
              <div class="bubble-meta">
                <span>${escapeHtml(dateStr)}, ${escapeHtml(timeStr)}</span>
                ${statusLabel}
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    messagesArea.scrollTop = messagesArea.scrollHeight;
    if (window.applyPrivacyMasking) window.applyPrivacyMasking();
  }

  async function openConversation(recipient) {
    activeRecipient = recipient;
    if (workspace) workspace.classList.add('mobile-chat-open');
    if (emptyState) emptyState.style.display = 'none';
    if (activeView) activeView.style.display = 'flex';
    if (activeAvatar) activeAvatar.textContent = getAvatarText(recipient);
    if (activeTitle) {
      if (window.setSensitiveValue) window.setSensitiveValue(activeTitle, recipient);
      else activeTitle.textContent = recipient;
    }

    const conv = conversations.find((c) => c.recipient === recipient);
    if (activeMeta) {
      const countText = conv && conv.messageCount ? `${conv.messageCount} messages` : 'New chat';
      activeMeta.textContent = conv && conv.country ? `${conv.country} • ${countText}` : countText;
    }

    if (messagesArea) {
      messagesArea.innerHTML = `<div class="chat-thread-empty">Loading messages...</div>`;
    }

    renderConversationList();

    try {
      const res = await fetch(`/api/messages/conversation/${encodeURIComponent(recipient)}`);
      const data = await res.json();
      if (data.success) {
        renderMessages(data.messages || []);
      }
    } catch (err) {
      if (window.showToast) window.showToast(`Failed to load chat: ${err.message}`, 'error');
    }
  }

  window.closeMobileChat = () => {
    if (workspace) workspace.classList.remove('mobile-chat-open');
  };

  window.openNewChatModal = () => {
    const modal = document.getElementById('new-chat-modal');
    const phoneInput = document.getElementById('new-chat-phone');
    if (modal) modal.style.display = 'flex';
    if (phoneInput) {
      phoneInput.value = '';
      setTimeout(() => phoneInput.focus(), 60);
    }
  };

  window.closeNewChatModal = () => {
    const modal = document.getElementById('new-chat-modal');
    if (modal) modal.style.display = 'none';
  };

  window.confirmStartNewChat = () => {
    const countryEl = document.getElementById('new-chat-country');
    const phoneEl = document.getElementById('new-chat-phone');
    if (!phoneEl) return;

    let digits = phoneEl.value.replace(/\D/g, '');
    const code = countryEl ? countryEl.value : '91';

    if (!digits) {
      if (window.showToast) window.showToast('Please enter a recipient phone number.', 'warn');
      phoneEl.focus();
      return;
    }

    if (code !== 'custom') {
      if (code === '880' && digits.startsWith('0')) digits = digits.substring(1);
      if (!digits.startsWith(code)) digits = code + digits;
    }

    if (digits.length < 8 || digits.length > 15) {
      if (window.showToast) window.showToast('Please enter a valid international number (8–15 digits).', 'warn');
      phoneEl.focus();
      return;
    }

    const formatted = `+${digits}`;
    window.closeNewChatModal();

    if (!conversations.some((c) => c.recipient === formatted)) {
      conversations.unshift({
        recipient: formatted,
        lastMessage: 'New conversation',
        lastStatus: 'queued',
        lastMessageAt: new Date().toISOString(),
        messageCount: 0,
        country: ''
      });
    }

    openConversation(formatted);
    if (messageInput) messageInput.focus();
  };

  function getFileExt(name) {
    const idx = String(name || '').lastIndexOf('.');
    return idx >= 0 ? String(name).slice(idx).toLowerCase() : '';
  }

  function isValidFileForType(file, type) {
    if (type === 'document') return true; // Any file allowed as Document
    const mime = (file.type || '').toLowerCase();
    const ext = getFileExt(file.name);
    if (type === 'image') {
      return mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg'].includes(ext);
    }
    if (type === 'video') {
      return mime.startsWith('video/') || ['.mp4', '.3gp', '.mov', '.mkv', '.avi', '.webm'].includes(ext);
    }
    if (type === 'audio') {
      return mime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.opus', '.flac'].includes(ext);
    }
    return false;
  }

  window.toggleChatAttachMenu = () => {
    if (!attachMenu) return;
    attachMenu.style.display = attachMenu.style.display === 'none' ? 'flex' : 'none';
  };

  window.closeChatAttachMenu = () => {
    if (attachMenu) attachMenu.style.display = 'none';
  };

  window.triggerChatAttach = (type) => {
    window.closeChatAttachMenu();
    const input = fileInputs[type];
    if (input) {
      input.value = '';
      input.click();
    }
  };

  window.clearChatAttachment = () => {
    selectedFile = null;
    selectedMessageType = null;
    Object.values(fileInputs).forEach((inp) => {
      if (inp) inp.value = '';
    });
    if (attachmentPreview) attachmentPreview.style.display = 'none';
  };

  Object.entries(fileInputs).forEach(([type, input]) => {
    if (!input) return;
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) {
        const file = input.files[0];
        if (!isValidFileForType(file, type)) {
          input.value = '';
          const label = type.charAt(0).toUpperCase() + type.slice(1);
          if (window.showToast) {
            window.showToast(`Only ${label.toLowerCase()} files are allowed for ${label}. Use Document to send any file.`, 'warn');
          }
          return;
        }
        selectedFile = file;
        selectedMessageType = type;
        if (attachmentName) attachmentName.textContent = file.name;
        if (attachmentTypeBadge) {
          attachmentTypeBadge.textContent = type.toUpperCase();
          attachmentTypeBadge.className = `chat-attach-type-badge badge-${type}`;
        }
        if (attachmentPreview) attachmentPreview.style.display = 'flex';
      } else {
        window.clearChatAttachment();
      }
    });
  });

  // Close attachment menu when clicking outside or pressing Escape
  document.addEventListener('click', (e) => {
    if (attachMenu && attachMenu.style.display !== 'none' && attachWrapper && !attachWrapper.contains(e.target)) {
      window.closeChatAttachMenu();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') window.closeChatAttachMenu();
  });

  if (searchInput) {
    let debounceTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        loadConversations(searchInput.value.trim());
      }, 220);
    });
  }

  if (messageInput) {
    messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        composerForm.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });
    messageInput.addEventListener('input', () => {
      messageInput.style.height = 'auto';
      messageInput.style.height = Math.min(messageInput.scrollHeight, 120) + 'px';
    });
  }

  if (composerForm) {
    composerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeRecipient) {
        if (window.showToast) window.showToast('Please select or start a chat first.', 'warn');
        return;
      }

      const content = messageInput ? messageInput.value.trim() : '';
      if (!content && !selectedFile) {
        if (window.showToast) window.showToast('Type a message or attach a file before sending.', 'warn');
        return;
      }

      const senderAccount = senderSelect ? senderSelect.value : '';
      if (!senderAccount) {
        if (window.showToast) window.showToast('No WhatsApp account linked. Please link one under Manage Accounts.', 'warn');
        return;
      }

      if (sendBtn) sendBtn.disabled = true;

      try {
        const formData = new FormData();
        formData.append('recipient', activeRecipient);
        formData.append('senderAccount', senderAccount);
        if (content) formData.append('message', content);
        if (selectedFile) {
          formData.append('file', selectedFile);
          if (selectedMessageType) formData.append('messageType', selectedMessageType);
        }

        const res = await fetch('/api/messages/send', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();

        if (!data.success) {
          if (window.showToast) window.showToast(data.error || 'Failed to send message.', 'error');
          return;
        }

        if (messageInput) {
          messageInput.value = '';
          messageInput.style.height = 'auto';
        }
        window.clearChatAttachment();
        if (window.showToast) window.showToast('Message sent successfully!', 'success');

        await loadConversations(searchInput ? searchInput.value.trim() : '');
        await openConversation(activeRecipient);
      } catch (err) {
        if (window.showToast) window.showToast(`Network error: ${err.message}`, 'error');
      } finally {
        if (sendBtn) sendBtn.disabled = false;
      }
    });
  }

  // Real-time refresh when a message is sent or fails via API
  window.addEventListener('message:sent', () => {
    loadConversations(searchInput ? searchInput.value.trim() : '');
    if (activeRecipient) openConversation(activeRecipient);
  });
  window.addEventListener('message:failed', () => {
    loadConversations(searchInput ? searchInput.value.trim() : '');
    if (activeRecipient) openConversation(activeRecipient);
  });

  document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('sender') === 'random' && senderSelect) {
      senderSelect.value = 'random';
    }
    await loadConversations();
    if (window.initialChatRecipient) {
      openConversation(window.initialChatRecipient);
    } else if (conversations.length > 0 && window.innerWidth > 768) {
      openConversation(conversations[0].recipient);
    }
  });
})();
