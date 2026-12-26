const path = require('path');
const messageService = require('../services/whatsapp/messageService');
const baileysService = require('../services/whatsapp/baileysService');
const Message = require('../models/Message');
const logger = require('../utils/logger');

exports.renderSend = async (req, res, next) => {
  try {
    const statusInfo = baileysService.getStatus();
    const accounts = baileysService.getAddedAccounts();
    const connectedAccounts = baileysService.getConnectedAccounts();

    res.render('messages/send', {
      title: 'Send WhatsApp Message',
      page: 'send',
      statusInfo,
      accounts,
      connectedAccounts
    });
  } catch (err) {
    logger.error('Error rendering send message page:', err);
    next(err);
  }
};

exports.renderHistory = async (req, res, next) => {
  try {
    const { page = 1, status = '', type = '', search = '' } = req.query;
    const statusInfo = baileysService.getStatus();
    const historyData = await messageService.getHistory({
      page: parseInt(page, 10) || 1,
      limit: 15,
      status,
      type,
      search
    });

    const stats = await messageService.getStats();

    res.render('messages/history', {
      title: 'Message History & Audit',
      page: 'history',
      statusInfo,
      history: historyData,
      stats,
      query: { page, status, type, search }
    });
  } catch (err) {
    logger.error('Error rendering message history page:', err);
    next(err);
  }
};

exports.sendMessageApi = async (req, res) => {
  try {
    // Forgiving parameter mapping (supports recipient, phone, to, number)
    const recipient = req.body.recipient || req.body.phone || req.body.to || req.body.number;
    const content = req.body.content || req.body.message || req.body.text || req.body.caption || '';
    const senderAccount = req.body.senderAccount || req.body.account || req.body.slot || null;
    const customFileName = req.body.customFileName || req.body.filename || req.body.fileName || null;
    const idempotencyKey = req.body.idempotencyKey || null;

    // File can come from req.file or req.files (upload.any() or upload.single())
    const file = (req.files && req.files.length > 0) ? req.files[0] : (req.file || null);

    if (!recipient) {
      return res.status(400).json({
        success: false,
        error: 'Recipient phone number is required (e.g. +8801712345678).'
      });
    }

    // Auto-detect messageType if not specified
    let messageType = (req.body.messageType || req.body.type || '').toLowerCase().trim();

    if (!messageType) {
      if (file) {
        const mime = (file.mimetype || '').toLowerCase();
        const ext = path.extname(file.originalname).toLowerCase();

        if (mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg'].includes(ext)) {
          messageType = 'image';
        } else if (mime.startsWith('video/') || ['.mp4', '.3gp', '.mov', '.mkv', '.avi', '.webm'].includes(ext)) {
          messageType = 'video';
        } else if (mime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.opus', '.flac'].includes(ext)) {
          messageType = 'audio';
        } else {
          messageType = 'document';
        }
      } else if (content && content.trim()) {
        messageType = 'text';
      } else {
        return res.status(400).json({
          success: false,
          error: 'Please provide message text or attach a file (image, video, audio, or document).'
        });
      }
    }

    const validTypes = ['text', 'image', 'video', 'document', 'audio'];
    if (!validTypes.includes(messageType)) {
      return res.status(400).json({
        success: false,
        error: `Invalid messageType "${messageType}". Supported types: ${validTypes.join(', ')}.`
      });
    }

    // Strict type validation for image, video, and audio (document accepts any file format)
    if (file && ['image', 'video', 'audio'].includes(messageType)) {
      const mime = (file.mimetype || '').toLowerCase();
      const ext = path.extname(file.originalname || '').toLowerCase();
      const isImage = mime.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg'].includes(ext);
      const isVideo = mime.startsWith('video/') || ['.mp4', '.3gp', '.mov', '.mkv', '.avi', '.webm'].includes(ext);
      const isAudio = mime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.opus', '.flac'].includes(ext);

      if (messageType === 'image' && !isImage) {
        return res.status(400).json({
          success: false,
          error: 'Only image files are allowed when sending as Image. To send other files, choose Document.'
        });
      }
      if (messageType === 'video' && !isVideo) {
        return res.status(400).json({
          success: false,
          error: 'Only video files are allowed when sending as Video. To send other files, choose Document.'
        });
      }
      if (messageType === 'audio' && !isAudio) {
        return res.status(400).json({
          success: false,
          error: 'Only audio files are allowed when sending as Audio. To send other files, choose Document.'
        });
      }
    }

    const randomSender = req.body.randomSender === true || req.body.randomSender === 'true' || req.body.random === true || req.body.random === 'true';

    const result = await messageService.sendMessage({
      senderAccount: senderAccount || null,
      randomSender,
      recipient,
      messageType,
      content,
      file,
      customFileName,
      idempotencyKey
    });

    const sentMsg = result?.message || result;
    return res.json({
      success: true,
      message: 'Message sent successfully!',
      senderAccount: sentMsg?.senderSessionId || null,
      senderPhone: sentMsg?.senderPhone || null,
      selectionMode: sentMsg?.metadata?.selectionMode || (randomSender || !senderAccount || senderAccount === 'random' ? 'random' : 'specific'),
      data: result
    });
  } catch (err) {
    logger.error('Error in sendMessageApi:', err.message);
    return res.status(400).json({
      success: false,
      error: err.message || 'Failed to dispatch message.'
    });
  }
};

exports.getMessageById = async (req, res) => {
  try {
    const { id } = req.params;
    const message = await Message.findOne({
      $or: [{ messageId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }]
    });

    if (!message) {
      return res.status(404).json({
        success: false,
        error: 'Message not found'
      });
    }

    return res.json({
      success: true,
      data: message
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};

exports.renderChat = async (req, res, next) => {
  try {
    const statusInfo = baileysService.getStatus();
    const accounts = baileysService.getAddedAccounts();
    const connectedAccounts = baileysService.getConnectedAccounts();
    const initialRecipient = req.query.to || '';

    res.render('messages/chat', {
      title: 'Send Message & Chats',
      page: 'send',
      statusInfo,
      accounts,
      connectedAccounts,
      initialRecipient
    });
  } catch (err) {
    logger.error('Error rendering chat workspace:', err);
    next(err);
  }
};

exports.getConversationsApi = async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const matchStage = search
      ? {
          $or: [
            { recipient: { $regex: search, $options: 'i' } },
            { content: { $regex: search, $options: 'i' } },
            { fileName: { $regex: search, $options: 'i' } }
          ]
        }
      : {};

    const conversations = await Message.aggregate([
      ...(Object.keys(matchStage).length ? [{ $match: matchStage }] : []),
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$recipient',
          recipient: { $first: '$recipient' },
          recipientJid: { $first: '$recipientJid' },
          lastMessage: { $first: '$content' },
          lastFileName: { $first: '$fileName' },
          lastType: { $first: '$messageType' },
          lastStatus: { $first: '$status' },
          lastMessageAt: { $first: '$createdAt' },
          senderSessionId: { $first: '$senderSessionId' },
          country: { $first: '$metadata.country' },
          messageCount: { $sum: 1 }
        }
      },
      { $sort: { lastMessageAt: -1 } },
      { $limit: 100 }
    ]);

    return res.json({
      success: true,
      conversations
    });
  } catch (err) {
    logger.error('Error fetching conversations:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
};

exports.getConversationMessagesApi = async (req, res) => {
  try {
    const rawRecipient = decodeURIComponent(req.params.recipient || '').trim();
    if (!rawRecipient) {
      return res.status(400).json({ success: false, error: 'Recipient is required.' });
    }
    const digitsOnly = rawRecipient.replace(/\D/g, '');
    const conditions = [{ recipient: rawRecipient }];
    if (digitsOnly) {
      conditions.push({ recipient: `+${digitsOnly}` });
      conditions.push({ recipient: digitsOnly });
      conditions.push({ recipientJid: `${digitsOnly}@s.whatsapp.net` });
    }

    const messages = await Message.find({ $or: conditions })
      .sort({ createdAt: 1 })
      .limit(200)
      .lean();

    return res.json({
      success: true,
      recipient: rawRecipient,
      messages
    });
  } catch (err) {
    logger.error('Error fetching conversation messages:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
};

exports.getHistoryApi = async (req, res) => {
  try {
    const { page, limit, status, type, search } = req.query;
    const result = await messageService.getHistory({ page, limit, status, type, search });
    return res.json({
      success: true,
      data: result
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message
    });
  }
};
