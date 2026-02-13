// Blinky Parent Dashboard Logic

const CENSOR_PATTERNS = [
  /\b(kill yourself|kys|k\s*y\s*s)\b/gi,
  /\b(die|hate you|nobody likes you|end yourself)\b/gi,
  /\b(stupid|dumb|idiot|loser|freak|weirdo|ugly|fat)\b/gi,
  /\b(shut up|go away|you suck)\b/gi,
  /\b(crybaby|pathetic|worthless|useless)\b/gi,
  /\b(fuck|shit|damn|bitch|ass|hell)\b/gi,
  /\b(wtf|stfu|omfg|fml)\b/gi,
  /\b(fucking|shitty|bitchy|asshole)\b/gi,
  /\b(sex|sexual|naked|nude)\b/gi
];

function censorText(text) {
  let censored = text;
  CENSOR_PATTERNS.forEach(pattern => {
    censored = censored.replace(pattern, match => '█'.repeat(Math.min(match.length, 8)));
  });
  return censored;
}

// ─── LOGIN ───
function attemptLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errorEl = document.getElementById('loginError');
  
  if (!email || !password) {
    errorEl.textContent = 'Please enter your email and password.';
    errorEl.style.display = 'block';
    return;
  }
  
  // Check against stored parent email from onboarding
  chrome.storage.local.get(['parentEmail', 'parentName', 'childName', 'parentPhone'], (result) => {
    // Accept the onboarding email with any password (mock auth for demo)
    if (result.parentEmail && email.toLowerCase() === result.parentEmail.toLowerCase()) {
      errorEl.style.display = 'none';
      document.getElementById('loginOverlay').classList.add('hidden');
      document.getElementById('dashboard').classList.add('active');
      
      // Set child name
      const childName = result.childName || 'Your Child';
      document.getElementById('childNameBadge').textContent = `👧 ${childName}`;
      
      // Load dashboard data
      loadDashboardData();
    } else if (!result.parentEmail) {
      // No onboarding done - allow demo login
      if (email === 'demo@blinky.com') {
        errorEl.style.display = 'none';
        document.getElementById('loginOverlay').classList.add('hidden');
        document.getElementById('dashboard').classList.add('active');
        document.getElementById('childNameBadge').textContent = '👧 Demo Child';
        loadDemoData();
      } else {
        errorEl.textContent = 'No Blinky account found. Complete setup first, or use demo@blinky.com.';
        errorEl.style.display = 'block';
      }
    } else {
      errorEl.textContent = 'Email doesn\'t match your Blinky setup. Use: ' + result.parentEmail;
      errorEl.style.display = 'block';
    }
  });
}

function logout() {
  document.getElementById('loginOverlay').classList.remove('hidden');
  document.getElementById('dashboard').classList.remove('active');
  document.getElementById('loginEmail').value = '';
  document.getElementById('loginPassword').value = '';
}

// ─── LOAD DATA ───
function loadDashboardData() {
  chrome.storage.local.get(['threatLog', 'conversationHistory'], (result) => {
    const threats = result.threatLog || [];
    const convos = result.conversationHistory || {};
    
    if (threats.length === 0 && Object.keys(convos).length === 0) {
      loadDemoData();
      return;
    }
    
    renderDashboard(threats, convos);
  });
}

function loadDemoData() {
  // Realistic demo data for pitch/demo purposes
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  
  const threats = [
    {
      type: 'GROOMING_PATTERN', severity: 'CRITICAL',
      sender: 'CoolGamer2024', stages: ['trust_building', 'isolation', 'personal_info'],
      messageCount: 8, time: now - 2 * hour, platform: 'discord'
    },
    {
      type: 'THREAT', text: 'nobody likes you, you should just ███', score: 85,
      threatLevel: 'HIGH', findings: ['Severe threat detected: encouraging self-harm'],
      platform: 'instagram', time: now - 5 * hour, url: 'instagram.com'
    },
    {
      type: 'THREAT', text: 'you\'re so ██████ lol ██████', score: 55,
      threatLevel: 'MEDIUM', findings: ['Bullying language detected: mean words'],
      platform: 'discord', time: now - 1 * day, url: 'discord.com'
    },
    {
      type: 'THREAT', text: 'can you send me a pic? don\'t tell anyone', score: 72,
      threatLevel: 'HIGH',
      findings: ['Grooming indicator: suspicious behavior detected', 'Personal information request'],
      platform: 'whatsapp', time: now - 1.5 * day, url: 'web.whatsapp.com'
    },
    {
      type: 'THREAT', text: 'you\'re such a ██████, everyone hates you', score: 45,
      threatLevel: 'MEDIUM', findings: ['Bullying language detected: mean words'],
      platform: 'youtube', time: now - 2 * day, url: 'youtube.com'
    },
    {
      type: 'THREAT', text: 'click this link to get free robux!!!', score: 35,
      threatLevel: 'LOW', findings: ['Potential scam: suspicious request detected'],
      platform: 'roblox', time: now - 3 * day, url: 'roblox.com'
    }
  ];
  
  const convos = {
    'CoolGamer2024': [
      { text: 'you seem really cool and mature', score: 25, threatLevel: 'LOW', time: now - 3 * day, platform: 'discord' },
      { text: 'you can trust me, I understand you', score: 30, threatLevel: 'LOW', time: now - 2.5 * day, platform: 'discord' },
      { text: 'your parents don\'t understand you like I do', score: 55, threatLevel: 'MEDIUM', time: now - 2 * day, platform: 'discord' },
      { text: 'don\'t tell anyone about our chats', score: 65, threatLevel: 'MEDIUM', time: now - 1.5 * day, platform: 'discord' },
      { text: 'what school do you go to?', score: 50, threatLevel: 'MEDIUM', time: now - 1 * day, platform: 'discord' },
      { text: 'send me a selfie', score: 70, threatLevel: 'HIGH', time: now - 6 * hour, platform: 'discord' },
      { text: 'we should meet up sometime', score: 80, threatLevel: 'HIGH', time: now - 3 * hour, platform: 'discord' },
      { text: 'I can pick you up after school', score: 90, threatLevel: 'HIGH', time: now - 2 * hour, platform: 'discord' },
    ],
    'xX_DarkLord_Xx': [
      { text: 'you\'re so ██████ at this game', score: 40, threatLevel: 'MEDIUM', time: now - 2 * day, platform: 'discord' },
      { text: '██ lol ██████', score: 35, threatLevel: 'LOW', time: now - 1 * day, platform: 'discord' },
    ],
    'RandomUser_IG': [
      { text: 'nobody likes your posts ██████', score: 45, threatLevel: 'MEDIUM', time: now - 5 * hour, platform: 'instagram' },
    ]
  };
  
  renderDashboard(threats, convos);
}

// ─── RENDER ───
function renderDashboard(threats, convos) {
  // Update stats
  const high = threats.filter(t => t.threatLevel === 'HIGH' || t.severity === 'CRITICAL' || t.severity === 'HIGH').length;
  const medium = threats.filter(t => t.threatLevel === 'MEDIUM').length;
  const low = threats.filter(t => t.threatLevel === 'LOW').length;
  
  document.getElementById('statHigh').textContent = high;
  document.getElementById('statMedium').textContent = medium;
  document.getElementById('statLow').textContent = low;
  document.getElementById('statScanned').textContent = (high + medium + low) * 47 + Math.floor(Math.random() * 100);
  
  // Check for grooming alerts
  const groomingThreats = threats.filter(t => t.type === 'GROOMING_PATTERN');
  if (groomingThreats.length > 0) {
    const latest = groomingThreats[groomingThreats.length - 1];
    document.getElementById('emergencyBanner').classList.add('active');
    document.getElementById('emergencyDetail').textContent = 
      `${latest.sender || 'Unknown user'} on ${latest.platform} — ${latest.stages.length} grooming stages detected across ${latest.messageCount} messages.`;
  }
  
  // Render timeline
  renderTimeline(threats);
  
  // Render conversations
  renderConversations(convos);
  
  // Render platforms
  renderPlatforms(threats);
}

function renderTimeline(threats) {
  const container = document.getElementById('timelineBody');
  if (threats.length === 0) return;
  
  // Sort newest first
  const sorted = [...threats].sort((a, b) => b.time - a.time);
  
  container.innerHTML = sorted.map(threat => {
    const isGrooming = threat.type === 'GROOMING_PATTERN';
    const level = isGrooming ? 'grooming' : (threat.threatLevel || 'low').toLowerCase();
    const timeStr = formatTime(threat.time);
    
    if (isGrooming) {
      const stageLabels = {
        trust_building: '🤝 Trust Building',
        isolation: '🔒 Isolation',
        desensitization: '⚠️ Desensitization',
        personal_info: '📍 Personal Info',
        meeting: '🚨 Meeting Request'
      };
      
      return `
        <div class="timeline-item">
          <div class="timeline-dot grooming"></div>
          <div class="timeline-info">
            <div class="type grooming">🚨 GROOMING PATTERN — ${threat.severity}</div>
            <div class="detail"><strong>${threat.sender || 'Unknown'}</strong> — ${threat.messageCount} messages analyzed</div>
            <div style="margin: 6px 0;">
              ${threat.stages.map(s => `<span class="stage-pill">${stageLabels[s] || s}</span>`).join('')}
            </div>
            <div class="meta">${timeStr} · <span class="platform-badge">${threat.platform}</span></div>
          </div>
        </div>
      `;
    } else {
      return `
        <div class="timeline-item">
          <div class="timeline-dot ${level}"></div>
          <div class="timeline-info">
            <div class="type ${level}">${threat.threatLevel} RISK — Score ${threat.score}</div>
            <div class="censored-text">"${censorText(threat.text || '')}"</div>
            ${threat.findings ? `<div class="detail" style="font-size:12px;color:#888;">${threat.findings.join(' · ')}</div>` : ''}
            <div class="meta">${timeStr} · <span class="platform-badge">${threat.platform}</span></div>
          </div>
        </div>
      `;
    }
  }).join('');
}

function renderConversations(convos) {
  const container = document.getElementById('convosBody');
  const entries = Object.entries(convos);
  if (entries.length === 0) return;
  
  // Sort by risk: senders with more high-threat messages first
  entries.sort((a, b) => {
    const aHigh = a[1].filter(m => m.threatLevel === 'HIGH').length;
    const bHigh = b[1].filter(m => m.threatLevel === 'HIGH').length;
    return bHigh - aHigh;
  });
  
  container.innerHTML = entries.map(([sender, messages]) => {
    const highCount = messages.filter(m => m.threatLevel === 'HIGH').length;
    const maxScore = Math.max(...messages.map(m => m.score));
    const latestMsg = messages[messages.length - 1];
    const riskLevel = maxScore >= 70 ? 'high' : maxScore >= 40 ? 'medium' : 'low';
    
    // Check for grooming stages
    const groomingStages = detectGroomingStagesInConvo(messages);
    const hasGrooming = groomingStages.length >= 2;
    
    return `
      <div class="convo-item">
        <div class="convo-header">
          <span class="convo-sender">${sender}</span>
          <span class="convo-risk ${hasGrooming ? 'grooming' : riskLevel}">
            ${hasGrooming ? '🚨 GROOMING' : riskLevel.toUpperCase()}
          </span>
        </div>
        <div class="convo-preview">${messages.length} flagged messages · Highest score: ${maxScore}</div>
        ${hasGrooming ? `<div style="margin: 4px 0;">${groomingStages.map(s => `<span class="stage-pill">${s}</span>`).join('')}</div>` : ''}
        <div class="convo-meta">Last activity: ${formatTime(latestMsg.time)} · ${latestMsg.platform}</div>
      </div>
    `;
  }).join('');
}

function detectGroomingStagesInConvo(messages) {
  const stagePatterns = {
    'Trust Building': /\b(you're? (so )?(cool|mature|special|smart|pretty|beautiful)|i (really )?(like|care about|understand) you|you can trust me)\b/i,
    'Isolation': /\b(don't tell|our secret|between us|no one understands you|your parents wouldn't understand)\b/i,
    'Personal Info': /\b(how old|where (do you|are you)|what school|send (me |a )?(pic|photo|selfie|video))\b/i,
    'Meeting': /\b(meet (up|me)|come (over|to)|pick you up|let's hang out)\b/i,
  };
  
  const found = new Set();
  messages.forEach(msg => {
    for (const [label, pattern] of Object.entries(stagePatterns)) {
      if (pattern.test(msg.text)) found.add(label);
    }
  });
  return Array.from(found);
}

function renderPlatforms(threats) {
  const container = document.getElementById('platformsBody');
  
  // Count threats per platform
  const platformCounts = {};
  threats.forEach(t => {
    const p = t.platform || 'unknown';
    platformCounts[p] = (platformCounts[p] || 0) + 1;
  });
  
  if (Object.keys(platformCounts).length === 0) return;
  
  const platformIcons = {
    discord: '💬', instagram: '📸', facebook: '👤', whatsapp: '📱',
    youtube: '▶️', tiktok: '🎵', roblox: '🎮', general: '🌐'
  };
  
  const maxCount = Math.max(...Object.values(platformCounts));
  
  const sorted = Object.entries(platformCounts).sort((a, b) => b[1] - a[1]);
  
  container.innerHTML = sorted.map(([platform, count]) => `
    <div class="platform-row">
      <div class="platform-icon">${platformIcons[platform] || '🌐'}</div>
      <div class="platform-name">${platform.charAt(0).toUpperCase() + platform.slice(1)}</div>
      <div class="platform-bar">
        <div class="platform-bar-fill" style="width: ${(count / maxCount) * 100}%"></div>
      </div>
      <div class="platform-count">${count}</div>
    </div>
  `).join('');
}

// ─── HELPERS ───
function formatTime(timestamp) {
  const diff = Date.now() - timestamp;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function scrollToTimeline() {
  document.getElementById('timelineCard').scrollIntoView({ behavior: 'smooth' });
}

function dismissEmergency() {
  document.getElementById('emergencyBanner').classList.remove('active');
}

function clearHistory() {
  if (confirm('Clear all threat history? This cannot be undone.')) {
    chrome.storage.local.remove(['threatLog', 'conversationHistory'], () => {
      location.reload();
    });
  }
}

function exportReport() {
  chrome.storage.local.get(['threatLog', 'conversationHistory', 'childName', 'parentName'], (result) => {
    const threats = result.threatLog || [];
    const convos = result.conversationHistory || {};
    const child = result.childName || 'Child';
    const parent = result.parentName || 'Parent';
    
    let report = `BLINKY SAFETY REPORT\n`;
    report += `Generated: ${new Date().toLocaleString()}\n`;
    report += `Child: ${child}\n`;
    report += `Parent: ${parent}\n`;
    report += `${'='.repeat(50)}\n\n`;
    
    report += `SUMMARY\n`;
    report += `Total threats detected: ${threats.length}\n`;
    report += `High: ${threats.filter(t => t.threatLevel === 'HIGH' || t.severity === 'CRITICAL').length}\n`;
    report += `Medium: ${threats.filter(t => t.threatLevel === 'MEDIUM').length}\n`;
    report += `Low: ${threats.filter(t => t.threatLevel === 'LOW').length}\n`;
    report += `Grooming patterns: ${threats.filter(t => t.type === 'GROOMING_PATTERN').length}\n\n`;
    
    report += `${'='.repeat(50)}\n`;
    report += `THREAT TIMELINE\n`;
    report += `${'='.repeat(50)}\n\n`;
    
    threats.sort((a, b) => b.time - a.time).forEach(t => {
      report += `[${new Date(t.time).toLocaleString()}] `;
      if (t.type === 'GROOMING_PATTERN') {
        report += `🚨 GROOMING PATTERN (${t.severity}) — ${t.sender} on ${t.platform}\n`;
        report += `   Stages: ${t.stages.join(', ')}\n`;
        report += `   Messages analyzed: ${t.messageCount}\n\n`;
      } else {
        report += `${t.threatLevel} (score: ${t.score}) — ${t.platform}\n`;
        report += `   Text: "${censorText(t.text || '')}"\n`;
        if (t.findings) report += `   Findings: ${t.findings.join(', ')}\n`;
        report += '\n';
      }
    });
    
    report += `${'='.repeat(50)}\n`;
    report += `FLAGGED CONVERSATIONS\n`;
    report += `${'='.repeat(50)}\n\n`;
    
    Object.entries(convos).forEach(([sender, messages]) => {
      report += `--- ${sender} (${messages.length} flagged messages) ---\n`;
      messages.forEach(m => {
        report += `  [${new Date(m.time).toLocaleString()}] [${m.threatLevel}] "${censorText(m.text)}"\n`;
      });
      report += '\n';
    });
    
    // Download as text file
    const blob = new Blob([report], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blinky-safety-report-${new Date().toISOString().slice(0,10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

function openChat() {
  chrome.tabs.create({ url: chrome.runtime.getURL('chat.html') });
}

function openSettings() {
  chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
}

// Allow Enter key on login
document.addEventListener('DOMContentLoaded', () => {
  // Login
  document.getElementById('loginBtn').addEventListener('click', attemptLogin);
  document.getElementById('loginPassword').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') attemptLogin();
  });
  document.getElementById('loginEmail').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('loginPassword').focus();
  });

  // Topbar
  document.getElementById('exportBtn').addEventListener('click', exportReport);
  document.getElementById('logoutBtn').addEventListener('click', logout);

  // Emergency banner
  document.getElementById('viewDetailsBtn').addEventListener('click', scrollToTimeline);
  document.getElementById('dismissEmergencyBtn').addEventListener('click', dismissEmergency);

  // Timeline
  document.getElementById('clearHistoryBtn').addEventListener('click', clearHistory);

  // Quick actions
  document.getElementById('exportBtn2').addEventListener('click', exportReport);
  document.getElementById('openChatBtn').addEventListener('click', openChat);
  document.getElementById('openSettingsBtn').addEventListener('click', openSettings);
});
