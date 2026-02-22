// Blinky Content Script - Child Safety Monitor (Optimized)

class BlinkyMonitor {
  constructor() {
    this.isMonitoring = false;
    this.scanCache = new Map();        // hash → {result, timestamp}
    this.cacheExpiry = 5 * 60 * 1000;  // Cache results for 5 minutes
    this.blinkyPanel = null;
    this.pendingThreats = [];
    this.batchTimeout = null;
    this.scanQueue = [];               // Debounced scan queue
    this.scanTimer = null;
    this.conversationHistory = {};     // sender → [{text, score, time}]
    this.threatLog = [];               // All threats for parent dashboard
    
    this.init();
  }

  init() {
    // Bad words patterns for LOCAL-FIRST filtering (skip API for safe text)
    this.badWords = [
      /\b(kill yourself|kys|k\s*y\s*s)\b/gi,
      /\b(die|hate you|nobody likes you|end yourself)\b/gi,
      /\b(stupid|dumb|idiot|loser|freak|weirdo|ugly|fat)\b/gi,
      /\b(shut up|go away|you suck)\b/gi,
      /\b(crybaby|pathetic|worthless|useless)\b/gi,
      /\b(fuck|shit|damn|bitch|ass|hell)\b/gi,
      /\b(wtf|stfu|omfg|fml)\b/gi,
      /\b(fucking|shitty|bitchy|asshole)\b/gi,
      /\b(secret|don't tell|between us|our little secret)\b/gi,
      /\b(meet me|come over|where do you live|send me)\b/gi,
      /\b(special friend|mature for your age|trust me)\b/gi,
      /\b(sex|sexual|naked|nude)\b/gi
    ];

    // Grooming progression stages for pattern detection
    this.groomingStages = {
      trust_building: /\b(you're? (so )?(cool|mature|special|smart|pretty|beautiful|different)|i (really )?(like|care about|understand) you|you can trust me|i'm your friend)\b/gi,
      isolation: /\b(don't tell|our secret|between us|no one understands you like|your parents wouldn't understand|they don't care about you)\b/gi,
      desensitization: /\b(have you ever|do you know what|let me (show|teach)|it's normal|everyone does it|nothing wrong with)\b/gi,
      personal_info: /\b(how old|where (do you|are you)|what school|home alone|when.*parents|send (me |a )?(pic|photo|selfie|video))\b/gi,
      meeting: /\b(meet (up|me)|come (over|to)|pick you up|i('ll| will) come|give me your address|let's hang out)\b/gi,
    };
    
    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      switch (request.type) {
        case 'START_MONITORING':
          this.startMonitoring();
          break;
        case 'ANALYZE_SELECTED_TEXT':
          this.analyzeTextDirect(request.text, request.context);
          sendResponse({success: true});
          break;
        case 'SHOW_BLINKY_WARNING':
          this.showBlinkyWarning(request.data, request.originalText);
          sendResponse({success: true});
          break;
        case 'SHOW_OFFLINE_MESSAGE':
          this.showOfflineMessage();
          break;
        case 'GET_THREAT_LOG':
          sendResponse({ threats: this.threatLog, conversations: this.conversationHistory });
          break;
        case 'TOGGLE_SIDEBAR':
          this.toggleSidebar();
          sendResponse({success: true});
          break;
      }
    });

    // Load saved threat log from storage
    this.loadThreatLog();

    // Start monitoring immediately for chat platforms
    this.startMonitoring();
    
    // Create dock immediately on page load so it's always visible
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        this.initializeSidebarAndDock();
      });
    } else {
      // DOM already loaded
      this.initializeSidebarAndDock();
    }
  }
  
  initializeSidebarAndDock() {
    console.log('🚀 Initializing sidebar and dock...');
    
    // Make sure body exists
    if (!document.body) {
      console.warn('⚠️ Body not ready yet, retrying in 100ms...');
      setTimeout(() => this.initializeSidebarAndDock(), 100);
      return;
    }
    
    // Create sidebar (collapsed)
    const sidebar = this.createSidebar();
    sidebar.classList.add('collapsed');
    document.body.appendChild(sidebar);
    console.log('✅ Sidebar created and added (collapsed)');
    
    // Create dock (always visible)
    const dock = this.createDock();
    document.body.appendChild(dock);
    console.log('✅ Dock created and added (always visible)');
  }

  loadThreatLog() {
    chrome.storage.local.get(['threatLog', 'conversationHistory'], (result) => {
      if (result.threatLog) this.threatLog = result.threatLog;
      if (result.conversationHistory) this.conversationHistory = result.conversationHistory;
    });
  }

  saveThreatLog() {
    // Keep last 200 threats and last 50 messages per sender
    const trimmedLog = this.threatLog.slice(-200);
    const trimmedConvos = {};
    for (const [sender, messages] of Object.entries(this.conversationHistory)) {
      trimmedConvos[sender] = messages.slice(-50);
    }
    chrome.storage.local.set({ 
      threatLog: trimmedLog, 
      conversationHistory: trimmedConvos 
    });
  }

  startMonitoring() {
    if (this.isMonitoring) return;
    
    this.isMonitoring = true;
    console.log('👻 Blinky is now watching for your safety!');

    // Proactively censor bad words on the page
    this.censorPageContent();
    
    this.observeNewContent();
    this.showBlinkyActive();
  }

  // ─── OPTIMIZED: MutationObserver with debouncing ───
  observeNewContent() {
    let censorTimer = null;
    const observer = new MutationObserver((mutations) => {
      const textsToScan = [];
      let hasNewContent = false;
      
      mutations.forEach((mutation) => {
        if (this.isBlinkyElement(mutation.target)) return;
        
        mutation.addedNodes.forEach((node) => {
          if (this.isBlinkyElement(node)) return;
          hasNewContent = true;
          
          if (node.nodeType === Node.ELEMENT_NODE) {
            // Immediately censor bad words in new elements
            this.censorElementContent(node);
            this.collectTextsFromElement(node, textsToScan);
          } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
            // Immediately censor bad words in new text nodes
            this.censorTextNode(node);
            const text = node.textContent.trim();
            if (this.isValidMessage(text)) {
              textsToScan.push({ text, element: node });
            }
          }
        });
        
        if (mutation.type === 'characterData' && 
            mutation.target.textContent?.trim() &&
            !this.isBlinkyElement(mutation.target)) {
          this.censorTextNode(mutation.target);
          const text = mutation.target.textContent.trim();
          if (this.isValidMessage(text)) {
            textsToScan.push({ text, element: mutation.target });
          }
        }
      });
      
      // Debounce: batch all texts and process after 300ms of quiet
      if (textsToScan.length > 0) {
        this.scanQueue.push(...textsToScan);
        this.debounceScan();
      }

      // Debounced full page re-censor for lazy-loaded content
      if (hasNewContent) {
        if (censorTimer) clearTimeout(censorTimer);
        censorTimer = setTimeout(() => this.censorPageContent(), 500);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  debounceScan() {
    if (this.scanTimer) clearTimeout(this.scanTimer);
    this.scanTimer = setTimeout(() => {
      this.processScanQueue();
    }, 300); // Wait 300ms for DOM to settle
  }

  processScanQueue() {
    // Deduplicate by text content
    const seen = new Set();
    const unique = [];
    for (const item of this.scanQueue) {
      if (!seen.has(item.text)) {
        seen.add(item.text);
        unique.push(item);
      }
    }
    this.scanQueue = [];
    
    unique.forEach(({ text, element }) => {
      this.checkTextContent(text, element);
    });
  }

  isValidMessage(text) {
    return text && text.length >= 3 && text.length <= 500 && !this.isUIElement(text);
  }
  
  checkTextContent(text, element = null) {
    if (!this.isValidMessage(text)) return;
    
    // ─── OPTIMIZATION 1: Hash-based cache ───
    const hash = this.hashText(text);
    const cached = this.scanCache.get(hash);
    if (cached && (Date.now() - cached.timestamp < this.cacheExpiry)) {
      // Already scanned recently - use cached result
      if (cached.result && cached.result.score >= 20) {
        this.addThreatToBatch(cached.result, text, element);
      }
      return;
    }
    
    // ─── OPTIMIZATION 2: Local pattern matching first ───
    const localResult = this.localSafetyCheck(text);
    
    if (localResult.isSuspicious) {
      // Only send suspicious text to backend for full AI analysis
      this.analyzeTextDirect(text, this.detectContext(), element);
    } else {
      // Safe text - cache it and skip API call entirely
      this.scanCache.set(hash, { result: { score: 0 }, timestamp: Date.now() });
    }
  }

  // ─── LOCAL-FIRST: Fast client-side pattern matching ───
  localSafetyCheck(text) {
    const textLower = text.toLowerCase();
    let isSuspicious = false;
    let localScore = 0;
    
    // Check bad word patterns
    for (const pattern of this.badWords) {
      pattern.lastIndex = 0; // Reset regex state
      if (pattern.test(textLower)) {
        isSuspicious = true;
        localScore += 30;
      }
    }
    
    // Check grooming stages
    for (const [stage, pattern] of Object.entries(this.groomingStages)) {
      pattern.lastIndex = 0;
      if (pattern.test(textLower)) {
        isSuspicious = true;
        localScore += 25;
      }
    }
    
    // Check all caps (shouting)
    if (/\b[A-Z]{4,}\b/.test(text) && text.split(' ').length > 1) {
      localScore += 10;
      if (localScore > 20) isSuspicious = true;
    }
    
    return { isSuspicious, localScore };
  }

  // ─── CONVERSATION TRACKING: Track messages per sender ───
  trackMessage(text, score, threatLevel) {
    const platform = this.detectContext();
    const senderKey = this.detectSender() || `${platform}_unknown_${Date.now() % 10000}`;
    
    if (!this.conversationHistory[senderKey]) {
      this.conversationHistory[senderKey] = [];
    }
    
    this.conversationHistory[senderKey].push({
      text: text.substring(0, 100),
      score,
      threatLevel,
      time: Date.now(),
      platform
    });
    
    // Keep last 20 messages per sender
    if (this.conversationHistory[senderKey].length > 20) {
      this.conversationHistory[senderKey] = this.conversationHistory[senderKey].slice(-20);
    }
    
    // Check for grooming progression pattern
    const groomingAlert = this.detectGroomingPattern(senderKey);
    if (groomingAlert) {
      this.showGroomingAlert(groomingAlert, senderKey);
    }
    
    // Save to storage for parent dashboard
    this.saveThreatLog();
  }

  detectSender() {
    // Try to extract sender name from the page based on platform
    const platform = this.detectContext();
    let sender = null;
    
    try {
      switch (platform) {
        case 'discord':
          const discordUser = document.querySelector('[class*="username"]');
          sender = discordUser?.textContent?.trim();
          break;
        case 'instagram':
          const igUser = document.querySelector('[class*="notranslate"]');
          sender = igUser?.textContent?.trim();
          break;
        case 'whatsapp':
          const waUser = document.querySelector('[data-testid="conversation-info-header"] span');
          sender = waUser?.textContent?.trim();
          break;
        default:
          sender = null;
      }
    } catch (e) { /* ignore */ }
    
    return sender;
  }

  // ─── GROOMING PATTERN DETECTION ───
  detectGroomingPattern(senderKey) {
    const messages = this.conversationHistory[senderKey];
    if (!messages || messages.length < 3) return null;
    
    // Analyze last 10 messages for grooming stage progression
    const recent = messages.slice(-10);
    const stagesDetected = new Set();
    const stageTimeline = [];
    
    recent.forEach(msg => {
      const textLower = msg.text.toLowerCase();
      for (const [stage, pattern] of Object.entries(this.groomingStages)) {
        pattern.lastIndex = 0;
        if (pattern.test(textLower)) {
          stagesDetected.add(stage);
          stageTimeline.push({ stage, time: msg.time, text: msg.text });
        }
      }
    });
    
    // Grooming alert if 3+ different stages detected from same sender
    if (stagesDetected.size >= 3) {
      return {
        stages: Array.from(stagesDetected),
        timeline: stageTimeline,
        messageCount: recent.length,
        severity: stagesDetected.has('meeting') ? 'CRITICAL' : 'HIGH'
      };
    }
    
    // Also alert on 2 stages if one is meeting/personal info
    if (stagesDetected.size >= 2 && 
        (stagesDetected.has('meeting') || stagesDetected.has('personal_info'))) {
      return {
        stages: Array.from(stagesDetected),
        timeline: stageTimeline,
        messageCount: recent.length,
        severity: 'HIGH'
      };
    }
    
    return null;
  }

  showGroomingAlert(alert, senderKey) {
    // Remove existing panel first
    this.removeBlinkyPanel();
    
    const stageLabels = {
      trust_building: '🤝 Building Trust',
      isolation: '🔒 Trying to Isolate',
      desensitization: '⚠️ Pushing Boundaries',
      personal_info: '📍 Asking Personal Info',
      meeting: '🚨 Wants to Meet'
    };
    
    const panel = document.createElement('div');
    panel.id = 'blinky-safety-panel';
    panel.className = 'grooming-alert';
    panel.innerHTML = `
      <div class="blinky-header" style="background: rgba(255,0,0,0.15);">
        <img src="${chrome.runtime.getURL('images/blinky_sobbing.png')}" 
             alt="Blinky" class="blinky-avatar">
        <div class="blinky-title">
          <h3>🚨 Grooming Pattern Detected</h3>
          <span class="threat-level high">${alert.severity} RISK</span>
        </div>
        <button class="blinky-close" onclick="this.closest('#blinky-safety-panel').remove()">×</button>
      </div>
      
      <div class="blinky-content">
        <div class="warning-message" style="background: #ffe0e0; border-left: 4px solid #ff0000;">
          🚨 Blinky has been watching this conversation and noticed a <strong>dangerous pattern</strong>. 
          This person's messages follow a grooming pattern — this is how some adults try to trick kids online.
        </div>
        
        <div class="findings" style="margin-top: 12px;">
          <strong>Pattern detected over ${alert.messageCount} messages:</strong>
          <div style="margin-top: 8px;">
            ${alert.stages.map(stage => 
              `<div style="padding: 6px 10px; margin: 4px 0; background: rgba(255,0,0,0.08); border-radius: 8px; font-size: 13px;">
                ${stageLabels[stage] || stage}
              </div>`
            ).join('')}
          </div>
        </div>
        
        <div class="suggestions" style="margin-top: 12px;">
          <strong>What you should do RIGHT NOW:</strong>
          <div class="suggestion-buttons" style="margin-top: 8px;">
            <button class="suggestion-btn" style="background: #ff4444; color: white;" 
              onclick="blinkyMonitor.handleSuggestion('Block this person immediately')">🚫 Block This Person</button>
            <button class="suggestion-btn" style="background: #ff6600; color: white;" 
              onclick="blinkyMonitor.handleSuggestion('Tell a parent or teacher right now')">👨‍👩‍👧 Tell a Trusted Adult</button>
            <button class="suggestion-btn" 
              onclick="blinkyMonitor.handleSuggestion('Do not respond to any more messages')">🔇 Don't Reply</button>
          </div>
        </div>
        
        <div class="blinky-actions" style="margin-top: 12px;">
          <button class="action-btn help" onclick="blinkyMonitor.getHelp()" style="width: 100%;">🆘 Get Help Now</button>
        </div>
      </div>
    `;

    this.blinkyPanel = panel;
    document.body.appendChild(panel);
    
    // Log to parent dashboard
    this.threatLog.push({
      type: 'GROOMING_PATTERN',
      severity: alert.severity,
      sender: senderKey,
      stages: alert.stages,
      messageCount: alert.messageCount,
      time: Date.now(),
      platform: this.detectContext()
    });
    this.saveThreatLog();
  }

  collectTextsFromElement(element, results) {
    if (this.isBlinkyElement(element)) return;
    
    // Platform-specific message selectors for efficiency
    const platform = this.detectContext();
    const selectors = this.getPlatformSelectors(platform);
    
    let foundMessage = false;
    
    for (const selector of selectors) {
      const messageElements = element.querySelectorAll ? element.querySelectorAll(selector) : [];
      messageElements.forEach(msgEl => {
        if (this.isBlinkyElement(msgEl)) return;
        const text = msgEl.textContent?.trim();
        if (this.isValidMessage(text)) {
          results.push({ text, element: msgEl });
          foundMessage = true;
        }
      });
    }
    
    if (!foundMessage) {
      const elementText = element.textContent?.trim();
      if (this.isValidMessage(elementText)) {
        results.push({ text: elementText, element });
      }
    }
  }

  // ─── PLATFORM-SPECIFIC selectors for targeted scanning ───
  getPlatformSelectors(platform) {
    const platformSelectors = {
      discord: ['[class*="messageContent"]', '[class*="markup"]', '[id*="message-content"]'],
      instagram: ['div[dir="auto"]', '[class*="notranslate"]', 'span[dir="auto"]'],
      facebook: ['div[dir="auto"]', '[data-ad-preview="message"]', '[class*="message"]'],
      whatsapp: ['span.selectable-text', 'div.copyable-text span', '[data-testid="msg-container"] span'],
      youtube: ['#content-text', 'yt-formatted-string#content-text'],
      tiktok: ['[class*="CommentText"]', '[class*="comment-text"]'],
      roblox: ['[class*="chat-message"]', '.message-content'],
    };
    
    return platformSelectors[platform] || [
      '[data-testid*="message"]', '.message-content', '.message-text',
      'div[dir="auto"]', 'p', 'span'
    ];
  }
  
  isBlinkyElement(element) {
    if (!element) return false;
    
    // Check if element or any parent is a Blinky element
    let current = element;
    while (current && current !== document.body) {
      const className = current.className ? String(current.className) : '';
      if (current.id === 'blinky-sidebar' || 
          current.id === 'blinky-safety-panel' ||
          className.includes('blinky-') ||
          className.includes('blinky')) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }
  
  isUIElement(text) {
    const uiPatterns = [
      /^ic-/,  // Icon classes
      /emoji/i,
      /refreshed/i,
      /chevron/i,
      /menu/i,
      /^Send$/,
      /^OK, got it$/,
      /microphone/i,
      /voice message/i,
      /whatsapp needs/i,
      /stickers/i,
      /gifs/i,
      /^\s*$/, // Empty or whitespace
      /^[\w-]+$/, // Single words that look like CSS classes
      /default-contact/i,
      // UI interaction text
      /react to message/i,
      /reply to message/i,
      /see more options/i,
      /you sent/i,
      /^Enter$/,
      /^Clip$/,
      /^Today at/i,
      /^Yesterday at/i,
      /^\d{1,2}:\d{2}(AM|PM)$/i,
      /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i,
      /^\d{1,2}\/\d{1,2}\/\d{4}/,
      // Blinky-specific text
      /blinky/i,
      /safety/i,
      /threat/i,
      /detected/i,
      /findings/i,
      /suggestion/i
    ];
    
    return uiPatterns.some(pattern => pattern.test(text));
  }
  
  censorText(text) {
    // Censor harmful words so kids don't see them
    let censored = text;
    
    this.badWords.forEach(pattern => {
      pattern.lastIndex = 0;
      censored = censored.replace(pattern, (match) => {
        return '█'.repeat(Math.min(match.length, 8));
      });
    });
    
    return censored;
  }

  // ─── PROACTIVE PAGE CENSORING: Walk all text nodes and censor bad words ───
  censorPageContent() {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: (node) => {
          // Skip Blinky's own elements
          if (this.isBlinkyElement(node.parentNode)) return NodeFilter.FILTER_REJECT;
          // Skip script/style/textarea/input elements
          const tag = node.parentNode?.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'NOSCRIPT') {
            return NodeFilter.FILTER_REJECT;
          }
          // Only process nodes that contain bad words
          const text = node.textContent;
          if (!text || text.trim().length === 0) return NodeFilter.FILTER_REJECT;
          for (const pattern of this.badWords) {
            pattern.lastIndex = 0;
            if (pattern.test(text)) return NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_REJECT;
        }
      }
    );

    const nodesToCensor = [];
    while (walker.nextNode()) {
      nodesToCensor.push(walker.currentNode);
    }

    nodesToCensor.forEach(node => {
      const original = node.textContent;
      const censored = this.censorText(original);
      if (censored !== original) {
        node.textContent = censored;
      }
    });

    console.log(`🔇 Blinky censored ${nodesToCensor.length} text segments on the page`);
  }

  // Censor a single text node immediately
  censorTextNode(node) {
    if (!node || !node.textContent) return;
    const tag = node.parentNode?.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT') return;
    
    const original = node.textContent;
    const censored = this.censorText(original);
    if (censored !== original) {
      node.textContent = censored;
    }
  }

  // Censor all text within an element immediately
  censorElementContent(element) {
    if (!element || this.isBlinkyElement(element)) return;
    const tag = element.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT') return;
    
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    
    nodes.forEach(node => this.censorTextNode(node));
  }

  looksLikeMessage(text) {
    // Skip obvious UI elements
    if (this.isUIElement(text)) return false;
    
    // Skip timestamps and metadata
    if (/^\d{1,2}:\d{2}/.test(text)) return false;
    if (/^(Today|Yesterday|\w+ \d+)/.test(text)) return false;
    
    // Skip single words that are likely UI
    if (text.split(' ').length === 1 && text.length < 10) return false;
    
    // Must contain actual words (not just symbols/numbers)
    if (!/[a-zA-Z]{2,}/.test(text)) return false;
    
    return true;
  }
  
  detectContext() {
    const url = window.location.hostname;
    if (url.includes('discord')) return 'discord';
    if (url.includes('instagram')) return 'instagram';
    if (url.includes('facebook') || url.includes('messenger')) return 'facebook';
    if (url.includes('whatsapp')) return 'whatsapp';
    if (url.includes('youtube')) return 'youtube';
    if (url.includes('tiktok')) return 'tiktok';
    if (url.includes('roblox')) return 'roblox';
    return 'general';
  }

  showBlinkyWarning(data, originalText) {
    console.log('👻 showBlinkyWarning called with threat level:', data.threat_level, 'Text:', originalText.substring(0, 30));
    
    // Always add to sidebar notifications
    console.log('🔔 Calling showSidebarNotification from showBlinkyWarning...');
    this.showSidebarNotification(data, originalText);
    
    // Don't show if panel already exists
    if (this.blinkyPanel) {
      console.log('🚫 Panel already showing, skipping panel creation');
      return;
    }

    // Create Blinky warning panel
    console.log('📋 Creating Blinky panel...');
    this.blinkyPanel = this.createBlinkyPanel(data, originalText);
    document.body.appendChild(this.blinkyPanel);
    
    console.log('✅ Blinky panel added to DOM');

    // Auto-hide after 15 seconds unless it's high threat
    if (data.threat_level !== 'HIGH') {
      setTimeout(() => {
        this.removeBlinkyPanel();
      }, 15000);
    }
  }

  createBlinkyPanel(data, originalText) {
    const panel = document.createElement('div');
    panel.id = 'blinky-safety-panel';
    panel.innerHTML = `
      <div class="blinky-header">
        <img src="${chrome.runtime.getURL(`images/blinky_${data.blinky_emotion}.png`)}" 
             alt="Blinky" class="blinky-avatar">
        <div class="blinky-title">
          <h3>Blinky Safety Alert</h3>
          <span class="threat-level ${data.threat_level.toLowerCase()}">${data.threat_level} RISK</span>
        </div>
        <button class="blinky-close" onclick="this.closest('#blinky-safety-panel').remove()">×</button>
      </div>
      
      <div class="blinky-content">
        <div class="warning-message">
          ${this.getThreatMessage(data.threat_level)}
        </div>
        
        ${data.findings.length > 0 ? `
          <div class="findings">
            <strong>What I noticed:</strong>
            <ul>
              ${data.findings.map(finding => `<li>${finding}</li>`).join('')}
            </ul>
          </div>
        ` : ''}
        
        ${data.suggestions.length > 0 ? `
          <div class="suggestions">
            <strong>What you can do:</strong>
            <div class="suggestion-buttons">
              ${data.suggestions.map((suggestion, index) => 
                `<button class="suggestion-btn" onclick="blinkyMonitor.handleSuggestion('${suggestion}', ${index})">${suggestion}</button>`
              ).join('')}
            </div>
          </div>
        ` : ''}
        
        <div class="blinky-actions">
          <button class="action-btn safe" onclick="blinkyMonitor.markAsSafe()">I'm Safe</button>
          <button class="action-btn help" onclick="blinkyMonitor.getHelp()">Get Help</button>
        </div>
      </div>
    `;

    return panel;
  }

  getThreatMessage(threatLevel) {
    switch (threatLevel) {
      case 'HIGH':
        return "🚨 I'm worried about this message. It might not be safe. Please talk to a trusted adult right away.";
      case 'MEDIUM':
        return "⚠️ This message seems concerning. Be careful and consider talking to someone you trust.";
      case 'LOW':
        return "💛 I noticed something that might not be very nice. You don't have to respond to mean messages.";
      default:
        return "👻 I'm here to keep you safe online!";
    }
  }

  handleSuggestion(suggestion, index) {
    console.log(`Blinky suggestion selected: ${suggestion}`);
    // Could implement actual actions here (block user, report, etc.)
    this.showFeedback(`Good choice! ${suggestion}`);
  }

  markAsSafe() {
    this.showFeedback("Great! I'm glad you're safe. I'll keep watching out for you! 👻💙");
    this.removeBlinkyPanel();
  }

  getHelp() {
    this.showFeedback("Remember: Talk to a parent, teacher, or trusted adult. You can also call a helpline if you need immediate help.");
  }

  showFeedback(message) {
    const feedback = document.createElement('div');
    feedback.className = 'blinky-feedback';
    feedback.innerHTML = `
      <img src="${chrome.runtime.getURL('images/blinky_happy.png')}" alt="Blinky">
      <span>${message}</span>
    `;
    document.body.appendChild(feedback);

    setTimeout(() => {
      feedback.remove();
    }, 4000);
  }

  showOfflineMessage() {
    const offline = document.createElement('div');
    offline.className = 'blinky-offline';
    offline.innerHTML = `
      <img src="${chrome.runtime.getURL('images/blinky_neutral.png')}" alt="Blinky">
      <span>Blinky is taking a nap. Make sure the Blinky server is running!</span>
    `;
    document.body.appendChild(offline);

    setTimeout(() => {
      offline.remove();
    }, 3000);
  }

  removeBlinkyPanel() {
    if (this.blinkyPanel) {
      this.blinkyPanel.remove();
      this.blinkyPanel = null;
    }
  }
  
  highlightUnsafeText(element, data) {
    if (!element || !element.parentNode) return;
    
    const text = element.textContent;
    if (!text) return;
    
    console.log('🎨 Highlighting unsafe text:', text.substring(0, 30));
    
    // Create highlight wrapper
    const highlight = document.createElement('span');
    highlight.className = `blinky-highlight ${data.threat_level.toLowerCase()}`;
    highlight.style.cssText = `
      background: ${data.threat_level === 'HIGH' ? '#ff4444 !important' : data.threat_level === 'MEDIUM' ? '#ff8800 !important' : '#ffaa00 !important'};
      color: white !important;
      padding: 2px 4px !important;
      border-radius: 3px !important;
      cursor: pointer !important;
      position: relative !important;
      display: inline !important;
      font-weight: bold !important;
    `;
    // Censor the text before displaying
    const censoredText = this.censorText(text);
    highlight.textContent = censoredText;
    
    // Store original text as data attribute (for backend analysis only)
    highlight.setAttribute('data-original-text', text);
    
    // Add hover tooltip
    highlight.addEventListener('mouseenter', (e) => {
      this.showTooltip(e.target, data);
    });
    
    highlight.addEventListener('mouseleave', () => {
      this.hideTooltip();
    });
    
    try {
      element.parentNode.replaceChild(highlight, element);
      console.log('✅ Text highlighted successfully');
    } catch (error) {
      console.error('❌ Highlighting failed:', error);
    }
  }
  
  showTooltip(element, data) {
    // Remove existing tooltip
    this.hideTooltip();
    
    const tooltip = document.createElement('div');
    tooltip.id = 'blinky-tooltip';
    tooltip.innerHTML = `
      <div class="tooltip-header">
        <img src="${chrome.runtime.getURL(`images/blinky_${data.blinky_emotion}.png`)}" class="tooltip-blinky">
        <span class="tooltip-level">${data.threat_level} RISK</span>
      </div>
      <div class="tooltip-content">
        <div class="tooltip-findings">
          <strong>Why it's concerning:</strong>
          <ul>
            ${data.findings.map(finding => `<li>${finding}</li>`).join('')}
          </ul>
        </div>
        ${data.suggestions.length > 0 ? `
          <div class="tooltip-suggestions">
            <strong>How to respond:</strong>
            <ul>
              ${data.suggestions.map(suggestion => `<li>${suggestion}</li>`).join('')}
            </ul>
          </div>
        ` : ''}
      </div>
    `;
    
    document.body.appendChild(tooltip);
    
    // Position tooltip near the highlighted element
    const rect = element.getBoundingClientRect();
    const tooltipHeight = 200; // Approximate tooltip height
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    
    tooltip.style.position = 'fixed';
    tooltip.style.left = rect.left + 'px';
    tooltip.style.zIndex = '999999';
    
    // Show above if not enough space below
    if (spaceBelow < tooltipHeight && spaceAbove > tooltipHeight) {
      tooltip.style.bottom = (window.innerHeight - rect.top + 10) + 'px';
      tooltip.classList.add('tooltip-above');
    } else {
      tooltip.style.top = (rect.bottom + 10) + 'px';
    }
  }
  
  hideTooltip() {
    const tooltip = document.getElementById('blinky-tooltip');
    if (tooltip) {
      tooltip.remove();
    }
  }
  
  showSidebarNotification(data, text) {
    console.log('🔔 [showSidebarNotification] ENTRY - threat level:', data.threat_level, 'score:', data.score);
    
    // Get existing sidebar and dock (they should always exist now)
    let sidebar = document.getElementById('blinky-sidebar');
    let dock = document.getElementById('blinky-dock');
    
    console.log('📦 [showSidebarNotification] Current state - Sidebar exists:', !!sidebar, ' | Dock exists:', !!dock);
    
    // If they don't exist for some reason, create them
    if (!sidebar || !dock) {
      console.warn('⚠️ [showSidebarNotification] Sidebar or dock missing, recreating...');
      this.initializeSidebarAndDock();
      sidebar = document.getElementById('blinky-sidebar');
      dock = document.getElementById('blinky-dock');
    }
    
    console.log('📌 [showSidebarNotification] Getting notifications list...');
    const notificationsList = sidebar.querySelector('.notifications-list');
    
    console.log('📌 [showSidebarNotification] Notifications list found:', !!notificationsList);
    
    if (!notificationsList) {
      console.error('❌ [showSidebarNotification] CRITICAL: notifications-list element not found in sidebar!');
      console.log('Sidebar HTML:', sidebar.innerHTML ? sidebar.innerHTML.substring(0, 200) : 'NO HTML');
      return;
    }
    
    console.log('📌 [showSidebarNotification] Notifications list current children count:', notificationsList.children.length);
    console.log('📌 [showSidebarNotification] Notifications list styles:', window.getComputedStyle(notificationsList).display, window.getComputedStyle(notificationsList).visibility);
    
    // Update badge count if sidebar is collapsed
    if (sidebar.classList.contains('collapsed')) {
      console.log('💼 [showSidebarNotification] Sidebar is collapsed, showing dock badge');
      
      let badge = document.getElementById('dock-badge');
      
      if (!badge) {
        console.log('🎫 [showSidebarNotification] Creating new badge...');
        badge = document.createElement('div');
        badge.className = 'dock-badge';
        badge.id = 'dock-badge';
        badge.textContent = '1';
        dock.appendChild(badge);
        console.log('✅ [showSidebarNotification] Badge created and added to dock');
      } else {
        // Update existing badge count
        const notifCount = notificationsList ? notificationsList.children.length + 1 : 1;
        badge.textContent = Math.min(notifCount, 99); // Cap at 99
        console.log('🎫 [showSidebarNotification] Badge updated, new count:', badge.textContent);
      }
      
      badge.style.display = 'flex';
      
      // Pulse animation on new notification
      dock.classList.add('pulse');
      setTimeout(() => dock.classList.remove('pulse'), 600);
      console.log('✨ [showSidebarNotification] Pulse animation added to dock');
    }
    
    console.log('📝 [showSidebarNotification] Creating notification element...');
    
    // Add notification to sidebar
    const notificationId = 'notif-' + Date.now();
    const notification = document.createElement('div');
    notification.className = `blinky-notification ${data.threat_level.toLowerCase()}`;
    notification.id = notificationId;
    
    // Censor the text in sidebar
    const censoredText = this.censorText(text);
    const displayText = censoredText.substring(0, 40) + (censoredText.length > 40 ? '...' : '');
    
    notification.innerHTML = `
      <div class="notification-header">
        <img src="${chrome.runtime.getURL(`images/blinky_${data.blinky_emotion}.png`)}" class="mini-blinky">
        <span class="threat-badge">${data.threat_level}</span>
        <div class="detected-text">"${displayText}"</div>
        <span class="expand-arrow">▶</span>
        <button class="close-notification" onclick="event.stopPropagation(); this.closest('.blinky-notification').remove()">×</button>
      </div>
      <div class="notification-content" style="display: none;">
        <div class="findings">
          <strong>Why concerning:</strong>
          <ul>
            ${data.findings.map(finding => `<li>${finding}</li>`).join('')}
          </ul>
        </div>
        ${data.suggestions.length > 0 ? `
          <div class="suggestions">
            <strong>How to respond:</strong>
            <ul>
              ${data.suggestions.map(suggestion => {
                if (suggestion.includes('You can say:')) {
                  const response = suggestion.replace('You can say: ', '').replace(/["']/g, '');
                  return `<li>${suggestion} <button class="copy-btn" onclick="blinkyMonitor.copyResponse('${response}')">📋 Copy</button></li>`;
                }
                return `<li>${suggestion}</li>`;
              }).join('')}
            </ul>
          </div>
        ` : ''}
      </div>
    `;
    
    console.log('✅ [showSidebarNotification] Notification HTML created');
    
    // Add click handler to header
    const header = notification.querySelector('.notification-header');
    header.addEventListener('click', () => this.toggleNotification(notificationId));
    console.log('✅ [showSidebarNotification] Click handler added to notification');
    
    console.log('📌 [showSidebarNotification] About to insert notification. List currently has:', notificationsList.children.length, 'children');
    notificationsList.insertBefore(notification, notificationsList.firstChild);
    console.log('✅ [showSidebarNotification] Notification inserted! List now has:', notificationsList.children.length, 'children');
    
    // Verify the notification is actually in the DOM
    const addedNotif = document.getElementById(notificationId);
    console.log('🔍 [showSidebarNotification] Verification - notification exists in DOM:', !!addedNotif);
    if (addedNotif) {
      console.log('🔍 [showSidebarNotification] Notification computed styles:', {
        display: window.getComputedStyle(addedNotif).display,
        visibility: window.getComputedStyle(addedNotif).visibility,
        opacity: window.getComputedStyle(addedNotif).opacity,
        height: window.getComputedStyle(addedNotif).height
      });
    }
    
    // Limit to 5 notifications
    const notifications = notificationsList.children;
    if (notifications.length > 5) {
      notifications[notifications.length - 1].remove();
      console.log('🧹 [showSidebarNotification] Removed old notification (limit 5)');
    }
    
    // Start cleanup monitoring
    this.startCleanupMonitoring();
    console.log('✅ [showSidebarNotification] Cleanup monitoring started');
    console.log('🔔 [showSidebarNotification] EXIT - sidebar notification complete');
  }
  
  toggleNotification(notificationId) {
    const notification = document.getElementById(notificationId);
    if (!notification) return;
    
    const content = notification.querySelector('.notification-content');
    const arrow = notification.querySelector('.expand-arrow');
    
    if (content.style.display === 'none') {
      content.style.display = 'block';
      arrow.textContent = '▼';
    } else {
      content.style.display = 'none';
      arrow.textContent = '▶';
    }
  }
  
  startCleanupMonitoring() {
    if (this.cleanupInterval) return;
    
    this.cleanupInterval = setInterval(() => {
      this.cleanupOffscreenHighlights();
    }, 2000);
  }
  
  cleanupOffscreenHighlights() {
    const highlights = document.querySelectorAll('.blinky-highlight');
    highlights.forEach(highlight => {
      if (!document.body.contains(highlight) || !this.isElementVisible(highlight)) {
        highlight.remove();
      }
    });
  }
  
  isElementVisible(element) {
    return element.offsetParent !== null && element.offsetWidth > 0 && element.offsetHeight > 0;
  }
  
  openChat() {
    window.open(chrome.runtime.getURL('chat.html'), '_blank');
  }
  
  createFloatingChatWidget() {
    const widget = document.createElement('div');
    widget.id = 'blinky-chat-widget';
    widget.innerHTML = `
      <div class="chat-widget-header" onclick="blinkyMonitor.toggleChatWidget()">
        <img src="${chrome.runtime.getURL('images/blinky_wink.png')}" class="widget-blinky">
        <span>Chat with Blinky</span>
        <span class="widget-arrow">▲</span>
      </div>
      <div class="chat-widget-content" style="display: none;">
        <div class="widget-messages" id="widgetMessages"></div>
        <div class="widget-input">
          <input type="text" id="widgetInput" placeholder="Ask Blinky..." maxlength="200">
          <button onclick="blinkyMonitor.sendWidgetMessage()">💬</button>
        </div>
      </div>
    `;
    document.body.appendChild(widget);
    return widget;
  }
  
  toggleChatWidget() {
    const content = document.querySelector('.chat-widget-content');
    const arrow = document.querySelector('.widget-arrow');
    
    if (content.style.display === 'none') {
      content.style.display = 'block';
      arrow.textContent = '▼';
    } else {
      content.style.display = 'none';
      arrow.textContent = '▲';
    }
  }
  
  async sendWidgetMessage() {
    const input = document.getElementById('widgetInput');
    const message = input.value.trim();
    if (!message) return;
    
    input.value = '';
    this.addWidgetMessage(message, 'user');
    
    try {
      const response = await fetch('http://localhost:5000/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message })
      });
      
      const data = await response.json();
      if (data.success) {
        this.addWidgetMessage(data.response, 'blinky');
      } else {
        this.addWidgetMessage("I'm having trouble thinking! Try the full chat page. 👻", 'blinky');
      }
    } catch (error) {
      this.addWidgetMessage("Can't connect! Make sure Blinky server is running. 😅", 'blinky');
    }
  }
  
  addWidgetMessage(content, sender) {
    const messages = document.getElementById('widgetMessages');
    const msgDiv = document.createElement('div');
    msgDiv.className = `widget-message ${sender}`;
    msgDiv.textContent = content;
    messages.appendChild(msgDiv);
    messages.scrollTop = messages.scrollHeight;
  }
  
  copyResponse(text) {
    navigator.clipboard.writeText(text).then(() => {
      this.showFeedback(`Response copied: "${text}" 📋`);
    }).catch(() => {
      // Fallback for older browsers
      const textArea = document.createElement('textarea');
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      this.showFeedback(`Response copied: "${text}" 📋`);
    });
  }
  
  createSidebar() {
    console.log('🏗️ Creating sidebar element...');
    const sidebar = document.createElement('div');
    sidebar.id = 'blinky-sidebar';
    sidebar.innerHTML = `
      <div class="sidebar-header">
        <img src="${chrome.runtime.getURL('images/blinky_neutral.png')}" class="sidebar-blinky">
        <h3>Blinky Safety</h3>
        <button class="position-toggle" id="position-toggle-btn" title="Switch sides">⇄</button>
        <button class="toggle-sidebar" id="blinky-close-btn">×</button>
      </div>
      <div class="notifications-list"></div>
      <div class="sidebar-footer">
        <div class="emergency-contact" id="emergency-info" style="display: none;">
          <div class="emergency-header">
            <strong>🆘 Need Help?</strong>
          </div>
          <div class="contact-info">
            <div>Contact your parent/guardian:</div>
            <div id="parent-contact"></div>
          </div>
        </div>
        <button class="chat-btn" onclick="blinkyMonitor.openChat()">
          👻 Chat with Blinky
        </button>
        <small>Click highlighted text for details</small>
      </div>
    `;
    
    console.log('✅ Sidebar element created with ID:', sidebar.id);
    
    // Load and display emergency contact info
    this.loadEmergencyContacts();
    
    // Add event listeners after creating the sidebar
    setTimeout(() => {
      const closeBtn = document.getElementById('blinky-close-btn');
      const positionBtn = document.getElementById('position-toggle-btn');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => this.toggleSidebar());
      }
      if (positionBtn) {
        positionBtn.addEventListener('click', () => this.toggleSidebarPosition());
      }
    }, 100);
    
    return sidebar;
  }
  
  loadEmergencyContacts() {
    chrome.storage.local.get(['parentName', 'parentPhone', 'setupComplete'], (result) => {
      if (result.setupComplete && result.parentName && result.parentPhone) {
        const emergencyInfo = document.getElementById('emergency-info');
        const parentContact = document.getElementById('parent-contact');
        
        if (emergencyInfo && parentContact) {
          parentContact.innerHTML = `
            <div style="font-size: 11px; margin: 4px 0;">
              <strong>${result.parentName}</strong><br>
              📞 ${result.parentPhone}
            </div>
          `;
          emergencyInfo.style.display = 'block';
        }
      }
    });
  }
  
  createDock() {
    console.log('🏗️ Creating dock element...');
    const dock = document.createElement('div');
    dock.id = 'blinky-dock';
    
    // Check if sidebar was on right side
    const sidebar = document.getElementById('blinky-sidebar');
    if (sidebar && sidebar.classList.contains('right-side')) {
      dock.classList.add('right-side');
    }
    
    dock.innerHTML = `
      <img src="${chrome.runtime.getURL('images/blinky_wink.png')}" alt="Blinky">
      <div class="dock-text">BLINKY</div>
    `;
    dock.onclick = () => this.toggleSidebar();
    console.log('✅ Dock element created with ID:', dock.id);
    return dock;
  }
  
  toggleSidebar() {
    console.log('🔄 toggleSidebar called');
    let sidebar = document.getElementById('blinky-sidebar');
    let dock = document.getElementById('blinky-dock');
    const badge = document.getElementById('dock-badge');
    
    console.log('📦 Current state - Sidebar:', !!sidebar, 'Dock:', !!dock, 'Badge:', !!badge);
    
    // If sidebar doesn't exist, create it and show it
    if (!sidebar) {
      console.log('🆕 Sidebar does not exist, creating...');
      sidebar = this.createSidebar();
      document.body.appendChild(sidebar);
      console.log('✅ Sidebar created and appended (visible)');
      // Don't add 'collapsed' class - show it immediately
      return; // Exit here, sidebar is now visible
    }
    
    if (sidebar) {
      console.log('🔍 Sidebar exists, checking collapsed state:', sidebar.classList.contains('collapsed'));
      if (sidebar.classList.contains('collapsed')) {
        // Show sidebar, hide dock
        console.log('📖 Expanding sidebar...');
        sidebar.classList.remove('collapsed');
        if (dock) {
          console.log('🗑️ Removing dock');
          dock.remove();
        }
        
        // Clear badge count since user is viewing notifications
        if (badge) {
          console.log('🗑️ Removing badge');
          badge.remove();
        }
      } else {
        // Hide sidebar, show dock
        console.log('📕 Collapsing sidebar...');
        sidebar.classList.add('collapsed');
        if (!dock) {
          console.log('🆕 Creating dock for collapsed sidebar...');
          dock = this.createDock();
          document.body.appendChild(dock);
          
          // Recreate badge with current count
          const notificationsList = sidebar.querySelector('.notifications-list');
          const notifCount = notificationsList ? notificationsList.children.length : 0;
          console.log('📊 Notification count:', notifCount);
          if (notifCount > 0) {
            const newBadge = document.createElement('div');
            newBadge.className = 'dock-badge';
            newBadge.id = 'dock-badge';
            newBadge.textContent = Math.min(notifCount, 99);
            dock.appendChild(newBadge);
            console.log('🔔 Badge added with count:', newBadge.textContent);
          }
        }
      }
    }
  }
  
  toggleSidebarPosition() {
    const sidebar = document.getElementById('blinky-sidebar');
    const dock = document.getElementById('blinky-dock');
    
    if (sidebar) {
      if (sidebar.classList.contains('left-side')) {
        sidebar.classList.remove('left-side');
        sidebar.classList.add('right-side');
        if (dock) {
          dock.classList.remove('left-side');
          dock.classList.add('right-side');
        }
      } else {
        sidebar.classList.remove('right-side');
        sidebar.classList.add('left-side');
        if (dock) {
          dock.classList.remove('right-side');
          dock.classList.add('left-side');
        }
      }
    }
  }

  async analyzeTextDirect(text, context = 'manual', element = null) {
    console.log('📝 analyzeTextDirect called:', { context, textLength: text.length, hasElement: !!element });
    
    // Check cache first
    const hash = this.hashText(text);
    const cached = this.scanCache.get(hash);
    if (cached && (Date.now() - cached.timestamp < this.cacheExpiry)) {
      console.log('💾 Using cached result, score:', cached.result?.score);
      if (cached.result && cached.result.score >= 20) {
        console.log('🔴 Cached threat detected, calling addThreatToBatch');
        this.addThreatToBatch(cached.result, text, element);
      } else {
        this.showSafeMessage(context);
      }
      return;
    }

    try {
      console.log('🌐 Calling API for analysis...');
      const response = await fetch('http://localhost:5000/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, context })
      });

      if (!response.ok) throw new Error(`Server error: ${response.status}`);

      const result = await response.json();
      console.log('📊 API Response:', { success: result.success, score: result.data?.score, thread_level: result.data?.threat_level });
      
      // Cache the result
      this.scanCache.set(hash, { result: result.data, timestamp: Date.now() });
      
      if (result.success && result.data.score >= 20) {
        console.log('🚨 Threat detected! Score:', result.data.score, 'Level:', result.data.threat_level);
        console.log('📋 Calling addThreatToBatch with:', { score: result.data.score, element });
        this.addThreatToBatch(result.data, text, element);
        
        // Track in conversation history
        this.trackMessage(text, result.data.score, result.data.threat_level);
        
        // Log threat for parent dashboard
        this.threatLog.push({
          type: 'THREAT',
          text: text.substring(0, 100),
          score: result.data.score,
          threatLevel: result.data.threat_level,
          findings: result.data.findings,
          platform: this.detectContext(),
          time: Date.now(),
          url: window.location.hostname
        });
        this.saveThreatLog();
      } else {
        console.log('✅ Content is safe or score too low:', result.data?.score);
        this.showSafeMessage(context);
      }
      
    } catch (error) {
      console.error('❌ Analysis error:', error);
      // Don't spam offline messages - only show for manual scans
      if (context === 'manual') this.showOfflineMessage();
    }
  }

  showSafeMessage() {
    // Only show safe message for manual scans, not auto-detection
    if (arguments[0] === 'manual') {
      const safe = document.createElement('div');
      safe.className = 'blinky-feedback';
      safe.innerHTML = `
        <img src="${chrome.runtime.getURL('images/blinky_happy.png')}" alt="Blinky">
        <span>Blinky says this looks safe! 😊</span>
      `;
      document.body.appendChild(safe);

      setTimeout(() => {
        safe.remove();
      }, 3000);
    }
  }
  
  addThreatToBatch(data, text, element = null, context = 'auto') {
    console.log('🚨 [addThreatToBatch] Adding threat to batch:', { text: text.substring(0, 30), hasElement: !!element, threatLevel: data.threat_level, context });
    
    this.pendingThreats.push({ data, text, element });
    
    console.log('🎨 [addThreatToBatch] Checking if element needs highlighting...');
    // Highlight immediately if element provided
    if (element && element.parentNode) {
      console.log('🎨 [addThreatToBatch] Attempting to highlight element');
      try {
        this.highlightUnsafeText(element, data);
        console.log('✅ [addThreatToBatch] Element highlighted successfully');
      } catch (highlightError) {
        console.error('❌ [addThreatToBatch] Error highlighting:', highlightError);
      }
    } else {
      console.log('⚠️ [addThreatToBatch] No element to highlight, adding to sidebar only');
    }
    
    // Always show in sidebar
    console.log('📌 [addThreatToBatch] Calling showSidebarNotification...');
    try {
      this.showSidebarNotification(data, text, context);
      console.log('✅ [addThreatToBatch] showSidebarNotification completed');
    } catch (sidebarError) {
      console.error('❌ [addThreatToBatch] Error in showSidebarNotification:', sidebarError);
    }
    
    // Clear pending threats immediately since we processed this one
    this.pendingThreats = [];
    if (this.batchTimeout) {
      clearTimeout(this.batchTimeout);
      this.batchTimeout = null;
    }
  }
  
  showBatchedThreats() {
    if (this.pendingThreats.length === 0) return;
    
    console.log(`📊 Processing ${this.pendingThreats.length} batched threats`);
    
    // Show each threat as sidebar notification (without highlighting again)
    this.pendingThreats.forEach(threat => {
      if (!threat.element) {
        // Only show sidebar notification if no element to highlight
        this.showSidebarNotification(threat.data, threat.text);
      }
    });
    
    // Clear pending threats
    this.pendingThreats = [];
    this.batchTimeout = null;
  }

  showBlinkyActive() {
    const active = document.createElement('div');
    active.className = 'blinky-feedback';
    active.innerHTML = `
      <img src="${chrome.runtime.getURL('images/blinky_wink.png')}" alt="Blinky">
      <span>Blinky is watching to keep you safe! 👻</span>
    `;
    document.body.appendChild(active);

    setTimeout(() => {
      active.remove();
    }, 3000);
  }

  hashText(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return hash;
  }
}

// Initialize Blinky Monitor
const blinkyMonitor = new BlinkyMonitor();

// Make it globally accessible for button clicks
window.blinkyMonitor = blinkyMonitor;

// Test functions for debugging
window.testBlinky = function() {
  const testData = {
    is_safe: false,
    threat_level: 'MEDIUM',
    score: 65,
    blinky_emotion: 'single_cry',
    findings: ['Test finding: This is a test message'],
    suggestions: ['This is a test', 'Tell an adult'],
    context: 'test'
  };
  blinkyMonitor.showBlinkyWarning(testData, 'Test message');
};

window.testHighlight = function() {
  // Find first text element and highlight it
  const textElements = document.querySelectorAll('p, span, div, h1, h2, h3');
  for (let element of textElements) {
    if (element.textContent?.trim().length > 10 && !blinkyMonitor.isBlinkyElement(element)) {
      const testData = {
        threat_level: 'HIGH',
        findings: ['Test threat detected'],
        suggestions: ['This is a test']
      };
      blinkyMonitor.highlightUnsafeText(element, testData);
      break;
    }
  }
};

console.log('👻 Blinky Monitor initialized!');
console.log('Test commands: testBlinky() or testHighlight()');