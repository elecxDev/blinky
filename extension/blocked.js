// Blinky Blocked Site Page

document.addEventListener('DOMContentLoaded', () => {
  // Get URL parameters
  const urlParams = new URLSearchParams(window.location.search);
  const blockedUrl = urlParams.get('url') || 'Unknown site';
  const reason = urlParams.get('reason') || 'inappropriate';
  
  // Update display
  displayBlockedInfo(blockedUrl, reason);
  
  // Load statistics
  loadBlockedStats();
  
  // Show random safety tip
  showRandomSafetyTip();
  
  // Set up button handlers
  setupButtons();
  
  // Add keyboard shortcuts
  setupKeyboardShortcuts();
});

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Escape key = Go Back
    if (e.key === 'Escape') {
      document.getElementById('goBackBtn').click();
    }
    // Ctrl/Cmd + D = Dashboard
    if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
      e.preventDefault();
      document.getElementById('dashboardBtn').click();
    }
  });
}

function displayBlockedInfo(url, reason) {
  // Display the blocked URL
  document.getElementById('urlDisplay').textContent = url;
  
  // Customize message based on reason
  const reasonBox = document.getElementById('reasonBox');
  const reasonTitle = document.getElementById('reasonTitle');
  const reasonText = document.getElementById('reasonText');
  
  const reasons = {
    adult: {
      icon: '🔞',
      title: 'Adult Content Detected',
      text: 'This website contains content that\'s only for adults. It\'s not appropriate for you right now, and that\'s okay! There are plenty of cool, safe sites to explore instead.',
      color: '#FF6B6B'
    },
    scam: {
      icon: '⚠️',
      title: 'Possible Scam/Phishing Site',
      text: 'This website might be trying to trick you or steal information. These sites can be dangerous even for adults. Good thing Blinky caught it!',
      color: '#FF8A00'
    },
    spam: {
      icon: '🚫',
      title: 'Spam or Suspicious Link',
      text: 'This link looks suspicious and might lead to spam, viruses, or other harmful content. It\'s better to stay away from it.',
      color: '#FF8A00'
    },
    gambling: {
      icon: '🎰',
      title: 'Gambling Website',
      text: 'This is a gambling website. These sites can be addictive and harmful, and they\'re definitely not for kids.',
      color: '#FF6B6B'
    },
    inappropriate: {
      icon: '🚫',
      title: 'Inappropriate Content',
      text: 'This website may contain content that\'s not suitable or safe for you. Let\'s find something better to explore!',
      color: '#FF8A00'
    }
  };
  
  const reasonInfo = reasons[reason] || reasons.inappropriate;
  
  reasonTitle.innerHTML = `${reasonInfo.icon} ${reasonInfo.title}`;
  reasonText.textContent = reasonInfo.text;
  reasonBox.style.borderLeftColor = reasonInfo.color;
}

function loadBlockedStats() {
  chrome.storage.local.get(['blockedSitesCount', 'lastBlockedReset'], (result) => {
    let count = result.blockedSitesCount || 0;
    const lastReset = result.lastBlockedReset || Date.now();
    
    // Reset counter if it's a new day
    const today = new Date().toDateString();
    const lastResetDate = new Date(lastReset).toDateString();
    
    if (today !== lastResetDate) {
      count = 0;
      chrome.storage.local.set({ 
        blockedSitesCount: 0, 
        lastBlockedReset: Date.now() 
      });
    }
    
    // Increment count for this block
    count++;
    chrome.storage.local.set({ blockedSitesCount: count });
    
    // Display count
    document.getElementById('blockedCount').textContent = count;
  });
}

function setupButtons() {
  // Go Back button
  document.getElementById('goBackBtn').addEventListener('click', () => {
    // Try to go back in history
    if (window.history.length > 1) {
      window.history.back();
    } else {
      // If no history, go to a safe default page
      window.location.href = 'https://www.google.com';
    }
  });
  
  // Safe Search button
  document.getElementById('safeSearchBtn').addEventListener('click', () => {
    // Redirect to Google Safe Search
    window.location.href = 'https://www.google.com/search?safe=active';
  });
  
  // Contact Parent button
  document.getElementById('dashboardBtn').addEventListener('click', () => {
    // Open parent dashboard
    chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  });
}

function showRandomSafetyTip() {
  const safetyTips = [
    "If you ever see a link that looks suspicious or someone asks you to click a weird link, it's always better to ask a trusted adult first. Blinky is here 24/7 to help keep you safe! 🛡️",
    "Never share your personal information (like your address, phone number, or school name) with people you don't know in real life. Stay smart online! 🔒",
    "If someone online makes you feel uncomfortable or scared, tell a trusted adult right away. It's not tattling — it's being safe! 👨‍👩‍👧",
    "Remember: people online might not be who they say they are. It's okay to be cautious and protect yourself! 🎭",
    "If a website is asking you to download something or enter a password, check with a parent or guardian first. Better safe than sorry! ⬇️",
    "Pop-ups that say 'You Won!' or 'Claim Your Prize!' are almost always scams. Don't click them! Blinky's got your back! 🎁",
    "Strong passwords are like super strong shields! Use a mix of letters, numbers, and symbols to keep your accounts safe. 🛡️",
    "If something online seems too good to be true (like free Robux or V-Bucks), it probably is. Stay cautious! 💎",
    "Your online reputation matters! Think before you post, because the internet remembers everything. Be kind and smart! 💭",
    "If you're not sure if a website is safe, look for 'https://' at the start of the URL and a lock icon. These mean it's more secure! 🔐"
  ];
  
  const randomTip = safetyTips[Math.floor(Math.random() * safetyTips.length)];
  const tipElement = document.getElementById('safetyTip');
  if (tipElement) {
    tipElement.textContent = randomTip;
  }
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Escape key = Go Back
    if (e.key === 'Escape') {
      document.getElementById('goBackBtn').click();
    }
    // Ctrl/Cmd + D = Dashboard
    if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
      e.preventDefault();
      document.getElementById('dashboardBtn').click();
    }
  });
}
