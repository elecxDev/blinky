// Blinky Background Service Worker - Child Safety Companion

const API_URL = 'http://localhost:5000/analyze';

// ═══════════════════════════════════════════════════════════════════
// 🛡️ WEBSITE BLOCKLIST - Inappropriate & Harmful Sites
// ═══════════════════════════════════════════════════════════════════

const BLOCKED_SITES = {
  // Adult content sites
  adult: [
    'pornhub.com', 'xvideos.com', 'xnxx.com', 'redtube.com', 'youporn.com',
    'porn.com', 'xhamster.com', 'sex.com', 'tube8.com', 'beeg.com',
    'spankbang.com', 'eporner.com', 'txxx.com', 'drtuber.com', 'nuvid.com',
    'xxx.com', 'pornhd.com', 'hdzog.com', 'porn300.com', 'pornktube.com',
    'onlyfans.com', 'manyvids.com', 'clips4sale.com',
    // Partial matches (will use .includes())
    'porn', 'xxx', 'sex', 'adult', 'xvideos', 'xnxx'
  ],
  
  // Gambling sites
  gambling: [
    'draftkings.com', 'fanduel.com', 'bet365.com', 'pokerstars.com',
    'williamhill.com', 'betfair.com', 'bwin.com', 'unibet.com',
    'casino.com', 'slots.com', 'gambling.com', 'vegas.com',
    'casino', 'poker', 'slots', 'bet', 'gambling'
  ],
  
  // Scam/phishing patterns
  scam: [
    'free-robux', 'free-vbucks', 'get-free-', 'claim-free',
    'win-iphone', 'you-won', 'claim-prize', 'urgent-security',
    'verify-account', 'suspended-account', 'unusual-activity',
    'bit.ly', 'tinyurl.com', 'goo.gl', // URL shorteners often used in scams
  ],
  
  // Spam/suspicious patterns
  spam: [
    'click-here-now', 'limited-offer', '100-percent-free',
    'amazing-offer', 'act-now', 'congratulations-winner'
  ]
};

// Check if a URL should be blocked
function shouldBlockUrl(url) {
  if (!url) return { block: false };
  
  // Skip internal Chrome/extension URLs
  if (url.startsWith('chrome://') || 
      url.startsWith('chrome-extension://') || 
      url.startsWith('edge://') ||
      url.startsWith('about:') ||
      url.startsWith('data:')) {
    return { block: false };
  }
  
  const urlLower = url.toLowerCase();
  
  // Check adult content
  for (const site of BLOCKED_SITES.adult) {
    if (urlLower.includes(site)) {
      return { block: true, reason: 'adult', site };
    }
  }
  
  // Check gambling
  for (const site of BLOCKED_SITES.gambling) {
    if (urlLower.includes(site)) {
      return { block: true, reason: 'gambling', site };
    }
  }
  
  // Check scam patterns
  for (const pattern of BLOCKED_SITES.scam) {
    if (urlLower.includes(pattern)) {
      return { block: true, reason: 'scam', site: pattern };
    }
  }
  
  // Check spam patterns
  for (const pattern of BLOCKED_SITES.spam) {
    if (urlLower.includes(pattern)) {
      return { block: true, reason: 'spam', site: pattern };
    }
  }
  
  return { block: false };
}

// Create context menu for manual scanning
chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.create({
    id: "blinky-scan-text",
    title: "Ask Blinky to check this text",
    contexts: ["selection"]
  });
  
  // Open onboarding page on first install or if setup not completed
  if (details.reason === 'install') {
    console.log('👻 Blinky installed! Opening setup page.');
    chrome.tabs.create({
      url: chrome.runtime.getURL('onboarding.html')
    });
  } else {
    // Check if setup is completed on reload/update
    chrome.storage.local.get(['setupComplete'], (result) => {
      if (!result.setupComplete) {
        console.log('👻 Setup not completed. Opening setup page.');
        chrome.tabs.create({
          url: chrome.runtime.getURL('onboarding.html')
        });
      }
    });
  }
});

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "blinky-scan-text" && info.selectionText) {
    // Send directly to content script to handle the API call
    chrome.tabs.sendMessage(tab.id, {
      type: 'ANALYZE_SELECTED_TEXT',
      text: info.selectionText,
      context: 'manual'
    });
  }
});

// Main text analysis function
async function analyzeText(text, context = "auto", tabId = null) {
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: text,
        context: context
      })
    });

    if (!response.ok) {
      throw new Error(`Server error: ${response.status}`);
    }

    const result = await response.json();
    console.log('📊 Analysis result:', result);
    
    if (result.success) {
      console.log(`🔍 Safety check: ${result.data.is_safe ? 'SAFE' : 'UNSAFE'} (${result.data.threat_level}, score: ${result.data.score})`);
      
      // Show warning for any detected risk (LOW, MEDIUM, HIGH)
      if (result.data.score >= 20 && tabId) {
        console.log('📨 Sending warning to content script for score:', result.data.score);
        chrome.tabs.sendMessage(tabId, {
          type: 'SHOW_BLINKY_WARNING',
          data: result.data,
          originalText: text
        }, (response) => {
          if (chrome.runtime.lastError) {
            console.error('❌ Error sending message:', chrome.runtime.lastError);
          } else {
            console.log('✅ Message sent successfully');
          }
        });
      } else {
        console.log('✅ Content is safe or score too low:', result.data.score);
      }
    }

    return result;
  } catch (error) {
    console.error('Blinky analysis error:', error);
    
    // Show offline message
    if (tabId) {
      chrome.tabs.sendMessage(tabId, {
        type: 'SHOW_OFFLINE_MESSAGE'
      });
    }
    
    return { success: false, error: error.message };
  }
}

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.type) {
    case 'ANALYZE_TEXT':
      analyzeText(request.text, request.context, sender.tab?.id)
        .then(result => sendResponse(result))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true; // Keep message channel open for async response

    case 'POPUP_SCAN':
      analyzeText(request.text, "popup")
        .then(result => sendResponse(result))
        .catch(error => sendResponse({ success: false, error: error.message }));
      return true;

    case 'GET_BLINKY_STATUS':
      // Check if Blinky server is running
      fetch('http://localhost:5000/health')
        .then(response => response.json())
        .then(data => sendResponse({ online: true, status: data }))
        .catch(() => sendResponse({ online: false }));
      return true;
      
    case 'OPEN_CHAT_PAGE':
      chrome.tabs.create({ url: chrome.runtime.getURL('chat.html') });
      break;
    case 'OPEN_DASHBOARD':
      chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
      break;
  }
});

// Auto-scan new content on supported platforms
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // ═══ STEP 1: Check for blocked sites FIRST (before page loads) ═══
  if (changeInfo.url || (changeInfo.status === 'loading' && tab.url)) {
    const urlToCheck = changeInfo.url || tab.url;
    
    // Skip if already on blocked page or internal pages
    if (urlToCheck.includes('blocked.html') || 
        urlToCheck.startsWith('chrome://') || 
        urlToCheck.startsWith('chrome-extension://') ||
        urlToCheck.startsWith('edge://')) {
      return;
    }
    
    const blockCheck = shouldBlockUrl(urlToCheck);
    
    if (blockCheck.block) {
      console.log(`🛡️ BLOCKING: ${urlToCheck} (Reason: ${blockCheck.reason})`);
      
      // Redirect to blocked page with parameters
      const blockedPageUrl = chrome.runtime.getURL(
        `blocked.html?url=${encodeURIComponent(urlToCheck)}&reason=${blockCheck.reason}`
      );
      
      chrome.tabs.update(tabId, { url: blockedPageUrl });
      
      // Log the block event
      chrome.storage.local.get(['blockedSitesLog'], (result) => {
        const log = result.blockedSitesLog || [];
        log.push({
          url: urlToCheck,
          reason: blockCheck.reason,
          time: Date.now()
        });
        // Keep last 100 blocked attempts
        chrome.storage.local.set({ 
          blockedSitesLog: log.slice(-100) 
        });
      });
      
      return; // Stop processing - page is blocked
    }
  }
  
  // ═══ STEP 2: If not blocked, continue with normal monitoring ═══
  if (changeInfo.status === 'complete' && tab.url) {
    // Check if it's a social media or chat platform
    const supportedSites = [
      'discord.com',
      'instagram.com',
      'facebook.com',
      'messenger.com',
      'whatsapp.com',
      'telegram.org',
      'snapchat.com',
      'tiktok.com',
      'youtube.com',
      'twitch.tv',
      'roblox.com',
      'minecraft.net'
    ];

    const isSupportedSite = supportedSites.some(site => tab.url.includes(site));
    
    if (isSupportedSite) {
      // Inject content script and start monitoring
      chrome.tabs.sendMessage(tabId, {
        type: 'START_MONITORING',
        site: tab.url
      });
    }
  }
});