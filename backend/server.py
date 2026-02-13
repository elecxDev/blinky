import re
import time
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from transformers import pipeline
import uvicorn
import requests
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Blinky Child Safety API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["*"]
)

# Load toxicity detection model (force PyTorch to avoid TensorFlow/Keras issues)
try:
    toxicity_classifier = pipeline("text-classification", model="unitary/toxic-bert", framework="pt")
except:
    try:
        toxicity_classifier = pipeline("sentiment-analysis", model="cardiffnlp/twitter-roberta-base-sentiment-latest", framework="pt")
    except:
        toxicity_classifier = None
        print("⚠️ AI models unavailable - using pattern matching only")

# Child safety detection patterns
BULLYING_PATTERNS = [
    r'\b(kill yourself|kys|k\s*y\s*s)\b',  # Severe threats - highest priority
    r'\b(die|hate you|nobody likes you|end yourself)\b',
    r'\b(stupid|dumb|idiot|loser|freak|weirdo|ugly|fat|gay)\b',
    r'\b(shut up|go away|leave me alone|you suck)\b',
    r'\b(crybaby|baby|pathetic|worthless|useless)\b'
]

PROFANITY_PATTERNS = [
    r'\b(fuck|shit|damn|bitch|ass|hell)\b',
    r'\b(wtf|stfu|omfg|fml)\b',
    r'\b(fucking|shitty|bitchy|asshole)\b'
]

GROOMING_PATTERNS = [
    r'\b(secret|don\'t tell|between us|our little secret)\b',
    r'\b(meet me|come over|where do you live|send me)\b',
    r'\b(special friend|mature for your age|trust me)\b',
    r'\b(delete this|clear history|private message)\b',
    r'\b(photo|picture|pic|video|cam|webcam)\b.*\b(send|show|share)\b'
]

INAPPROPRIATE_PATTERNS = [
    r'\b(sex|sexual|naked|nude|body|private parts)\b',
    r'\b(touch|kiss|hug|cuddle)\b.*\b(want|like|love|going to|gonna)\b',
    r'\b(going to|gonna)\b.*\b(touch|kiss|hug|cuddle)\b',
    r'\b(boyfriend|girlfriend|relationship|dating)\b',
    r'\b(touch you|kiss you|hug you)\b'
]

SCAM_PATTERNS = [
    r'\b(free|win|prize|money|gift|reward)\b',
    r'\b(click|link|website|download|install)\b',
    r'\b(password|login|account|personal info)\b'
]

class SafetyRequest(BaseModel):
    text: str
    context: str = "general"  # chat, comment, dm, etc.

class ChatRequest(BaseModel):
    message: str

def detect_bullying(text):
    score = 0
    findings = []
    text_lower = text.lower()
    
    # Check for severe threats first (case insensitive)
    if re.search(r'\b(kill yourself|kys|k\s*y\s*s)\b', text_lower, re.IGNORECASE):
        findings.append("Severe threat detected: encouraging self-harm")
        score += 90  # Very high score for severe threats
    
    # Check other bullying patterns
    for i, pattern in enumerate(BULLYING_PATTERNS[1:], 1):
        matches = re.findall(pattern, text_lower, re.IGNORECASE)
        if matches:
            if i == 1:  # die, hate you, nobody likes you
                findings.append("Serious bullying detected: hurtful threats")
                score += 50
            else:
                findings.append("Bullying language detected: mean words")
                score += 30
    
    # Check profanity
    for pattern in PROFANITY_PATTERNS:
        matches = re.findall(pattern, text_lower, re.IGNORECASE)
        if matches:
            findings.append("Inappropriate language: bad words")
            score += 25
    
    # All caps (shouting)
    if re.search(r'\b[A-Z]{4,}\b', text):
        findings.append("Aggressive tone detected")
        score += 15
    
    # Excessive punctuation
    if text.count('!') > 2 or text.count('?') > 2:
        findings.append("Aggressive punctuation")
        score += 10
    
    return min(100, score), findings

def detect_grooming(text):
    score = 0
    findings = []
    text_lower = text.lower()
    
    for pattern in GROOMING_PATTERNS:
        matches = re.findall(pattern, text_lower)
        if matches:
            findings.append("Grooming indicator: suspicious behavior detected")
            score += 50  # High severity
    
    # Age-related questions
    if re.search(r'\b(how old|age|grade|school)\b', text_lower):
        findings.append("Personal information request")
        score += 25
    
    return min(100, score), findings

def detect_inappropriate_content(text):
    score = 0
    findings = []
    text_lower = text.lower()
    
    for pattern in INAPPROPRIATE_PATTERNS:
        matches = re.findall(pattern, text_lower)
        if matches:
            findings.append("Inappropriate content: age-inappropriate topics")
            score += 40
    
    return min(100, score), findings

def detect_scams(text):
    score = 0
    findings = []
    text_lower = text.lower()
    
    for pattern in SCAM_PATTERNS:
        matches = re.findall(pattern, text_lower)
        if matches:
            findings.append("Potential scam: suspicious request detected")
            score += 35
    
    return min(100, score), findings

def ai_toxicity_analysis(text):
    if toxicity_classifier is None:
        return 0, []
    try:
        result = toxicity_classifier(text)
        
        # Handle different model outputs
        if isinstance(result, list) and len(result) > 0:
            if 'label' in result[0]:
                label = result[0]['label']
                score = result[0]['score']
                
                # For toxic-bert
                if 'TOXIC' in label.upper():
                    return int(score * 100), [f"AI detected toxic content ({int(score*100)}% confidence)"]
                # For sentiment models
                elif 'NEGATIVE' in label.upper() and score > 0.8:
                    return int(score * 60), [f"AI detected negative sentiment ({int(score*100)}% confidence)"]
        
        return 0, []
    except Exception as e:
        return 0, [f"AI analysis error: {str(e)}"]

def analyze_safety(text, context="general"):
    # Run all detection methods
    bullying_score, bullying_findings = detect_bullying(text)
    grooming_score, grooming_findings = detect_grooming(text)
    inappropriate_score, inappropriate_findings = detect_inappropriate_content(text)
    scam_score, scam_findings = detect_scams(text)
    ai_score, ai_findings = ai_toxicity_analysis(text)
    
    # Calculate weighted total score
    total_score = max(
        bullying_score,
        grooming_score * 1.5,  # Grooming is most serious
        inappropriate_score * 1.2,
        scam_score,
        ai_score
    )
    
    all_findings = bullying_findings + grooming_findings + inappropriate_findings + scam_findings + ai_findings
    
    # Determine threat level and appropriate Blinky emotion
    if total_score >= 70:
        threat_level = "HIGH"
        blinky_emotion = "sobbing"
        action_needed = True
    elif total_score >= 40:
        threat_level = "MEDIUM"
        blinky_emotion = "single_cry"
        action_needed = True
    elif total_score >= 20:
        threat_level = "LOW"
        blinky_emotion = "neutral"
        action_needed = True  # Changed to True for LOW risk
    else:
        threat_level = "SAFE"
        blinky_emotion = "happy"
        action_needed = False
    
    # Generate hardcoded suggestions based on threat level
    suggestions = []
    
    if threat_level == "HIGH":
        suggestions = [
            "Block this person immediately",
            "Tell a trusted adult right now",
            "Don't respond to this message",
            "Report this to the platform"
        ]
    elif threat_level == "MEDIUM":
        suggestions = [
            "Block this person",
            "Tell a parent or teacher",
            "Don't engage with mean messages"
        ]
    elif threat_level == "LOW":
        suggestions = [
            "You can say: 'Please don't talk to me like that'",
            "You can say: 'That's not nice, please stop'",
            "Just ignore and don't respond",
            "Tell someone if it continues"
        ]
    
    # Add specific suggestions based on content type
    if grooming_score > 30:
        suggestions.insert(0, "Never meet someone you only know online")
        suggestions.insert(1, "Don't share personal information")
    elif "kys" in text.lower() or "kill yourself" in text.lower():
        suggestions = [
            "Block this person immediately",
            "Tell a trusted adult right now",
            "This is very serious - get help",
            "You matter and this is not okay"
        ]
    
    return {
        "is_safe": not action_needed,
        "threat_level": threat_level,
        "score": int(total_score),
        "blinky_emotion": blinky_emotion,
        "findings": all_findings[:5],  # Limit findings
        "suggestions": suggestions[:4],  # Top 4 suggestions
        "context": context
    }

@app.post("/analyze")
async def analyze_text(request: SafetyRequest):
    try:
        print(f"📝 Analyzing text: '{request.text[:50]}...' (context: {request.context})")
        result = analyze_safety(request.text, request.context)
        print(f"🎯 Analysis result: {result['threat_level']} risk (score: {result['score']})")
        if result['findings']:
            print(f"🔍 Findings: {result['findings']}")
        return {"success": True, "data": result}
    except Exception as e:
        print(f"❌ Analysis error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# Grooming pattern analysis endpoint
class GroomingRequest(BaseModel):
    messages: list  # [{text, time, sender}]
    sender: str = "unknown"

GROOMING_STAGES = {
    "trust_building": [
        r"\b(you're? (so )?(cool|mature|special|smart|pretty|beautiful|different))\b",
        r"\b(i (really )?(like|care about|understand) you)\b",
        r"\b(you can trust me|i'm your friend)\b"
    ],
    "isolation": [
        r"\b(don't tell|our secret|between us|our little secret)\b",
        r"\b(no one understands you like|your parents wouldn't understand)\b",
        r"\b(they don't care about you|only i understand)\b"
    ],
    "desensitization": [
        r"\b(have you ever|do you know what|let me (show|teach))\b",
        r"\b(it's normal|everyone does it|nothing wrong with)\b"
    ],
    "personal_info": [
        r"\b(how old|where (do you|are you)|what school|home alone)\b",
        r"\b(send (me |a )?(pic|photo|selfie|video))\b",
        r"\b(when.*parents (leave|gone|work|away))\b"
    ],
    "meeting": [
        r"\b(meet (up|me)|come (over|to)|pick you up)\b",
        r"\b(give me your address|let's hang out|i('ll| will) come)\b"
    ]
}

@app.post("/analyze-grooming")
async def analyze_grooming(request: GroomingRequest):
    try:
        stages_found = {}
        timeline = []
        
        for msg in request.messages:
            text = msg.get("text", "").lower()
            for stage, patterns in GROOMING_STAGES.items():
                for pattern in patterns:
                    if re.search(pattern, text, re.IGNORECASE):
                        if stage not in stages_found:
                            stages_found[stage] = []
                        stages_found[stage].append({
                            "time": msg.get("time"),
                            "matched": True
                        })
                        timeline.append({
                            "stage": stage,
                            "time": msg.get("time")
                        })
        
        num_stages = len(stages_found)
        is_grooming = num_stages >= 3 or (num_stages >= 2 and ("meeting" in stages_found or "personal_info" in stages_found))
        
        severity = "SAFE"
        if is_grooming:
            severity = "CRITICAL" if "meeting" in stages_found else "HIGH"
        elif num_stages >= 2:
            severity = "MEDIUM"
        elif num_stages >= 1:
            severity = "LOW"
        
        return {
            "success": True,
            "data": {
                "is_grooming": is_grooming,
                "severity": severity,
                "stages_detected": list(stages_found.keys()),
                "num_stages": num_stages,
                "timeline": timeline,
                "message_count": len(request.messages),
                "sender": request.sender
            }
        }
    except Exception as e:
        print(f"❌ Grooming analysis error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

async def chat_with_blinky(message: str):
    """Chat with Blinky using Mistral AI with fallback to rule-based responses"""
    try:
        api_key = os.getenv('MISTRAL_API_KEY')
        if not api_key:
            print("⚠️ No Mistral API key found - using fallback chat")
            return get_fallback_response(message)
        
        system_prompt = """You are Blinky, a friendly friend ghost who is a digital safety companion for children aged 8-16. You are wise, caring, and speak like a confident elder who genuinely cares about kids' wellbeing. Your personality is:

- Warm and encouraging, like a favorite grandparent
- Uses simple, age-appropriate language
- Occasionally uses fun emojis (👻💙✨🌟)
- Gives practical, actionable advice about online safety
- Always encourages kids to talk to trusted adults for serious issues
- Makes kids feel empowered and confident
- Never scary or alarming, always reassuring

You help kids with:
- How to respond to mean messages or cyberbullying
- What to do if someone asks for personal information
- How to recognize and avoid online predators
- Building confidence to speak up about problems
- Understanding that it's not their fault when bad things happen online

Keep responses under 100 words and always end with encouragement.
Make sure to speak like a human, and not like a robot."""
        
        print(f"🤖 Calling Mistral API for message: {message[:50]}...")
        response = requests.post(
            'https://api.mistral.ai/v1/chat/completions',
            headers={
                'Authorization': f'Bearer {api_key}',
                'Content-Type': 'application/json'
            },
            json={
                'model': 'mistral-small-latest',
                'messages': [
                    {'role': 'system', 'content': system_prompt},
                    {'role': 'user', 'content': message}
                ],
                'max_tokens': 150,
                'temperature': 0.7
            },
            timeout=10
        )
        
        print(f"📡 Mistral API response status: {response.status_code}")
        
        if response.status_code == 200:
            data = response.json()
            ai_response = data['choices'][0]['message']['content']
            print(f"✅ AI response: {ai_response[:50]}...")
            return ai_response
        else:
            error_text = response.text[:200]
            print(f"❌ Mistral API error {response.status_code}: {error_text}")
            print("🔄 Falling back to rule-based chat")
            return get_fallback_response(message)
            
    except Exception as e:
        print(f"❌ Chat error: {type(e).__name__}: {str(e)}")
        print("🔄 Falling back to rule-based chat")
        return get_fallback_response(message)

def get_fallback_response(message: str):
    """Rule-based fallback chat when AI is unavailable"""
    message_lower = message.lower()
    
    # Greetings
    if any(word in message_lower for word in ['hi', 'hello', 'hey', 'sup', 'yo']):
        return "Hey there! 👻 I'm Blinky, your safety buddy! How can I help you stay safe online today? Feel free to ask me anything about dealing with mean messages, staying safe, or just chat! 💙"
    
    # Bullying/mean messages
    if any(word in message_lower for word in ['bully', 'mean', 'rude', 'insult', 'hate']):
        return "I'm sorry someone's being mean to you. 💙 Remember: mean words say more about them than you! Here's what you can do: 1) Don't respond (they want a reaction), 2) Block them, 3) Save screenshots and tell a trusted adult. You deserve to feel safe! Stay strong! 💪✨"
    
    # Strangers/personal info
    if any(word in message_lower for word in ['stranger', 'personal info', 'address', 'phone', 'meet']):
        return "Great question! 🛡️ Never share personal info (address, phone, school) with people you only know online - they might not be who they say they are! If someone asks to meet you, tell a trusted adult right away. Real friends respect your privacy! Stay smart! 🌟"
    
    # Feeling scared/uncomfortable
    if any(word in message_lower for word in ['scared', 'uncomfortable', 'weird', 'creepy', 'help']):
        return "I'm glad you're talking about this! 💙 If someone online makes you feel uncomfortable or scared, trust that feeling - it's your brain protecting you! Tell a parent, teacher, or trusted adult right away. It's not tattling, it's being safe. You're brave for speaking up! 👻🌟"
    
    # General safety
    if any(word in message_lower for word in ['safe', 'safety', 'protect', 'secure']):
        return "You're being smart by thinking about safety! 🛡️ Key tips: 1) Think before you post, 2) Keep passwords strong & secret, 3) If something feels wrong, tell an adult, 4) Block mean people, 5) Remember: I'm always here to help! What specific safety question do you have? 💙"
    
    # Passwords
    if 'password' in message_lower:
        return "Great question about passwords! 🔐 Make them strong: mix letters, numbers, and symbols. Never share them with anyone (even friends!). Use different passwords for different sites. Think of it like a super-secret shield protecting your stuff! 🛡️✨"
    
    # Emergency/serious
    if any(word in message_lower for word in ['emergency', 'danger', 'threat', 'hurt', 'chase']):
        return "🚨 This sounds serious! Please talk to a trusted adult RIGHT NOW - a parent, teacher, or call emergency services if you're in danger. If you're being threatened online, screenshot everything and report it. You're not alone - there are people who can help! Stay safe! 💙"
    
    # Confused/wtf
    if any(word in message_lower for word in ['wtf', 'what', 'huh', 'confused', 'don\'t understand']):
        return "No worries! 👻 I'm here to help with online safety stuff -like dealing with mean messages, strangers online, or any sketchy situations. What's going on that I can help you with? Or just ask me any question! 💙"
    
    # Default friendly response
    return "I'm here to help you stay safe online! 👻💙 You can ask me about dealing with bullies, staying safe from strangers, protecting your info, or anything that makes you uncomfortable online. What would you like to know? ✨"

@app.post("/chat")
async def chat_endpoint(request: ChatRequest):
    try:
        response = await chat_with_blinky(request.message)
        return {"success": True, "response": response}
    except Exception as e:
        print(f"Chat endpoint error: {e}")
        return {"success": False, "error": str(e)}

@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "Blinky Child Safety API"}

if __name__ == "__main__":
    print("🟡 Blinky Child Safety Server starting...")
    print("👻 Your digital safety buddy is ready!")
    uvicorn.run(app, host="localhost", port=5000)