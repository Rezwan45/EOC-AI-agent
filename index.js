
// =========================
// EOC AI Agent Frontend JS
// Fixed auth (signup saves user, login validates), full chat + n8n + history
// =========================

// -------------------------
// Configuration
// -------------------------
const CONFIG = {
    // Your local n8n webhook URL (for chat/conversations)
    webhookUrl: 'http://localhost:5678/webhook/178c4134-d725-4cc3-98a5-3ad13eb9be5d/chat',
    // Voice assistant n8n webhook URL
    voiceWebhookUrl: 'http://localhost:5678/webhook/e56f82d0-74f2-49f3-b541-d5d6a5d840ce',
    // File upload n8n webhook URL
    fileUploadWebhookUrl: 'http://localhost:5678/webhook/3598cc3b-68c2-42a2-b861-7fead65507bb',
    // Backend API URL (for SQL Server integration)
    apiUrl: 'http://localhost:3000/api',
    // Google OAuth Client ID
    googleClientId: '448313640253-ro3ui7piv92l9cgjgei2qfthf7t30dbk.apps.googleusercontent.com'
};

// Test webhook connection (for debugging)
// You can call this function from browser console: testWebhookConnection()
async function testWebhookConnection() {
    console.log('🧪 Testing webhook connection...');
    console.log('📍 Webhook URL:', CONFIG.webhookUrl);
    
    try {
        const startTime = Date.now();
        const response = await fetch(CONFIG.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'test',
                message: 'Webhook connection test'
            })
        });
        const endTime = Date.now();
        const responseTime = endTime - startTime;
        
        const data = await response.text();
        console.log('📊 Webhook test results:');
        console.log('   Status:', response.status, response.statusText);
        console.log('   Response time:', responseTime + 'ms');
        console.log('   Response body:', data);
        console.log('   OK:', response.ok);
        
        if (response.ok) {
            console.log('✅ Webhook is working correctly!');
        } else {
            console.warn('⚠️ Webhook returned error status');
        }
        
        return response.ok;
    } catch (error) {
        console.error('❌ Webhook test failed:', error);
        console.error('Error details:', {
            name: error.name,
            message: error.message,
            stack: error.stack
        });
        
        if (error.name === 'TypeError' && error.message.includes('Failed to fetch')) {
            console.error('💡 Troubleshooting tips:');
            console.error('   1. Make sure n8n is running (check http://localhost:5678)');
            console.error('   2. Verify the webhook URL is correct:', CONFIG.webhookUrl);
            console.error('   3. Check if the workflow is active in n8n');
            console.error('   4. Check browser console for CORS errors');
        }
        
        return false;
    }
}

// Make it available globally for easy testing
window.testWebhookConnection = testWebhookConnection;

// Google Sign-In state
let googleUserData = null;

// -------------------------
// Global State
// -------------------------
let currentSessionId = null;
let currentConversationId = null;

let authMode = 'login'; // 'login' or 'signup'
let currentRole = '';
let currentUserEmail = '';

// Voice recording state
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;
let audioStream = null;
let recognition = null; // For speech-to-text transcription
let userTranscript = ''; // Store transcribed user input
let currentAudio = null; // Store current audio element for stopping
let currentAudioMessageId = null; // Store message ID with audio controls

// File upload state
let uploadedFiles = []; // Array to store uploaded files

// --- Simple local "user database" ---
const USERS_KEY = 'eoc_users';
const CURRENT_USER_KEY = 'eoc_current_user';

function getStoredUsers() {
    return JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
}

function saveStoredUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function setCurrentUser(user) {
    currentRole = user.role;
    currentUserEmail = user.email;
    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
}

function getCurrentUser() {
    const raw = localStorage.getItem(CURRENT_USER_KEY);
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function updateGreetingAndSidebar() {
    const greetEl = document.querySelector('.greet');
    const sidebarRoleSelect = document.getElementById('roleSelect');

    if (greetEl) {
        greetEl.textContent = currentRole
            ? `Hello ${currentRole}!`
            : 'Hello User!';
    }
    if (sidebarRoleSelect && currentRole) {
        sidebarRoleSelect.value = currentRole;
    }
}


// =========================
// Session & Conversation Init
// =========================

function initializeSession() {
    currentSessionId = localStorage.getItem('eoc_session_id');
    if (!currentSessionId) {
        currentSessionId = 'session-' + Date.now();
        localStorage.setItem('eoc_session_id', currentSessionId);
    }
    console.log('Session initialized:', currentSessionId);

    migrateOldConversations();
    loadConversationHistory();
}

// Initialize session management after login
function initializeSessionManagement() {
    // Initialize session and conversation history
    initializeSession();
    console.log('Session management initialized');
}

// Migrate any older, simple localStorage conversations into the newer format
function migrateOldConversations() {
    const oldConversation = localStorage.getItem('eoc_conversation');
    if (oldConversation) {
        try {
            const oldData = JSON.parse(oldConversation);
            if (oldData && oldData.length > 0) {
                const newConversation = {
                    id: 'conv-' + Date.now(),
                    title: 'Migrated Conversation',
                    messages: oldData,
                    timestamp: new Date().toISOString(),
                    sessionId: currentSessionId
                };

                const savedConversations = JSON.parse(localStorage.getItem('eoc_conversations') || '[]');
                savedConversations.unshift(newConversation);
                localStorage.setItem('eoc_conversations', JSON.stringify(savedConversations));

                localStorage.removeItem('eoc_conversation');
                console.log('Migrated old conversation to new format');
            }
        } catch (e) {
            console.error('Error migrating old conversation:', e);
        }
    }
}

// Start a completely new chat
function startNewChat() {
    // Save any existing conversation first
    if (document.getElementById('chat-container')?.children.length > 0) {
        saveCurrentConversation();
    }

    // Clear chat UI
    const chatContainer = document.getElementById('chat-container');
    if (chatContainer) {
        chatContainer.innerHTML = '';
    }

    // Clear uploaded files
    uploadedFiles = [];
    displayUploadedFiles();

    // Create new session + conversation IDs
    currentSessionId = 'session-' + Date.now();
    currentConversationId = 'conv-' + Date.now();
    localStorage.setItem('eoc_session_id', currentSessionId);

    addMessage('🧵 New conversation started.', 'assistant');
    console.log('New chat started:', currentSessionId, currentConversationId);
}

// =========================
// Conversation Save / Load
// =========================

async function saveCurrentConversation() {
    const chatContainer = document.getElementById('chat-container');
    if (!chatContainer) return;

    const messages = Array.from(chatContainer.children).map(msg => ({
        role: msg.classList.contains('user-message') ? 'user' : 'assistant',
        content: msg.textContent || msg.innerText || '',
        timestamp: new Date().toISOString()
    }));

    if (messages.length === 0) {
        console.log('No messages to save');
        return;
    }

    const firstUserMsg = messages.find(m => m.role === 'user')?.content || 'New Conversation';
    const conversationTitle = firstUserMsg.substring(0, 30) + (firstUserMsg.length > 30 ? '…' : '');
    const conversationId = currentConversationId || ('conv-' + Date.now());

    const conversation = {
        session_id: currentSessionId,
        conversation_id: conversationId,
        title: conversationTitle,
        messages: messages
    };

    console.log('Saving conversation:', conversation);

    try {
        const response = await fetch(CONFIG.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'save_conversation',
                conversation: conversation
            })
        });

        if (response.ok) {
            console.log('Conversation saved via n8n/Supabase');
            saveToLocalStorage(conversation);
        } else {
            console.error('Failed to save to Supabase, fallback to localStorage only');
            saveToLocalStorage(conversation);
        }
    } catch (error) {
        console.error('Error saving conversation:', error);
        saveToLocalStorage(conversation);
    }

    loadConversationHistory();
}

// Save conversation locally as backup
function saveToLocalStorage(conversation) {
    const savedConversations = JSON.parse(localStorage.getItem('eoc_conversations') || '[]');
    const idx = savedConversations.findIndex(c => c.id === conversation.conversation_id);

    const localConversation = {
        id: conversation.conversation_id,
        title: conversation.title,
        messages: conversation.messages,
        timestamp: new Date().toISOString(),
        sessionId: conversation.session_id
    };

    if (idx >= 0) {
        savedConversations[idx] = localConversation;
    } else {
        savedConversations.unshift(localConversation);
    }

    // Limit to last 20 conversations
    if (savedConversations.length > 20) {
        savedConversations.splice(20);
    }

    localStorage.setItem('eoc_conversations', JSON.stringify(savedConversations));
}

// Load conversation history (Supabase via n8n, fallback to local)
async function loadConversationHistory() {
    const historyContainer = document.getElementById('conversationHistory');
    if (!historyContainer) {
        console.error('conversationHistory container not found');
        return;
    }

    historyContainer.innerHTML = '<div style="color: rgba(255,255,255,0.6); font-size: 12px; padding: 10px; text-align: center;">Loading conversations...</div>';

    const localConversations = JSON.parse(localStorage.getItem('eoc_conversations') || '[]');
    console.log('Local conversations found:', localConversations.length);

    try {
        const response = await fetch(CONFIG.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'get_conversations',
                sessionId: currentSessionId
            })
        });

        if (response.ok) {
            const data = await response.json();
            const conversations = data.conversations || [];
            console.log('Loaded conversations from Supabase:', conversations.length);

            if (conversations.length > 0) {
                displayConversations(conversations);
            } else {
                displayConversations(localConversations);
            }
        } else {
            console.log('Failed to load from Supabase, using localStorage only');
            displayConversations(localConversations);
        }
    } catch (error) {
        console.error('Error loading conversations:', error);
        displayConversations(localConversations);
    }
}

// Render conversations into sidebar
function displayConversations(conversations) {
    const historyContainer = document.getElementById('conversationHistory');
    if (!historyContainer) return;

    historyContainer.innerHTML = '';

    if (!conversations || conversations.length === 0) {
        historyContainer.innerHTML = '<div style="color: rgba(255,255,255,0.6); font-size: 12px; padding: 10px; text-align: center;">No conversations yet</div>';
        return;
    }

    conversations.forEach(conversation => {
        const id = conversation.id || conversation.conversation_id;
        const title = conversation.title || 'Conversation';
        const ts = conversation.created_at || conversation.timestamp;
        const dateText = ts ? new Date(ts).toLocaleDateString() : '';

        const conversationItem = document.createElement('div');
        conversationItem.className = 'conversation-item';
        conversationItem.setAttribute('data-conversation-id', id);
        conversationItem.innerHTML = `
            <div class="conversation-title" title="${title}">${title}</div>
            <div class="conversation-date">${dateText}</div>
            <button class="conversation-delete" onclick="deleteConversation('${id}', event)">×</button>
        `;

        conversationItem.addEventListener('click', (e) => {
            if (!e.target.classList.contains('conversation-delete')) {
                loadConversation(id, e);
            }
        });

        historyContainer.appendChild(conversationItem);
    });
}

// Load a specific conversation (Supabase via n8n with local fallback)
async function loadConversation(conversationId, event) {
    console.log('Loading conversation:', conversationId);

    const chatContainer = document.getElementById('chat-container');
    if (!chatContainer) return;
    chatContainer.innerHTML = '<div class="loading-message">Loading conversation...</div>';

    // Save current before switching
    await saveCurrentConversation();

    try {
        const response = await fetch(CONFIG.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'get_conversation',
                conversationId: conversationId
            })
        });

        if (response.ok) {
            const data = await response.json();
            const conversation = data.conversation;

            if (conversation) {
                chatContainer.innerHTML = '';

                conversation.messages.forEach((msg, index) => {
                    setTimeout(() => {
                        addMessage(msg.content, msg.role);
                    }, index * 60);
                });

                currentSessionId = conversation.session_id;
                currentConversationId = conversation.conversation_id;
                localStorage.setItem('eoc_session_id', currentSessionId);

                console.log('Loaded conversation from Supabase:', conversationId);
            } else {
                console.log('Conversation not found in Supabase, loading from localStorage');
                loadConversationFromLocalStorage(conversationId);
            }
        } else {
            console.log('Failed to load from Supabase, loading from localStorage');
            loadConversationFromLocalStorage(conversationId);
        }
    } catch (error) {
        console.error('Error loading conversation:', error);
        loadConversationFromLocalStorage(conversationId);
    }

    // Highlight active conversation
    document.querySelectorAll('.conversation-item').forEach(item => {
        item.classList.remove('active');
    });
    const clickedItem = event
        ? event.target.closest('.conversation-item')
        : document.querySelector(`[data-conversation-id="${conversationId}"]`);
    if (clickedItem) clickedItem.classList.add('active');
}

// Local fallback load
function loadConversationFromLocalStorage(conversationId) {
    const savedConversations = JSON.parse(localStorage.getItem('eoc_conversations') || '[]');
    const conversation = savedConversations.find(c => c.id === conversationId);
    const chatContainer = document.getElementById('chat-container');
    if (!conversation || !chatContainer) {
        console.error('Conversation not found in localStorage:', conversationId);
        return;
    }

    chatContainer.innerHTML = '';
    conversation.messages.forEach(msg => {
        addMessage(msg.content, msg.role);
    });

    currentSessionId = conversation.sessionId;
    currentConversationId = conversation.id;
    localStorage.setItem('eoc_session_id', currentSessionId);

    console.log('Loaded conversation from localStorage:', conversationId);
}

// Delete conversation
function deleteConversation(conversationId, event) {
    event.stopPropagation();
    if (!confirm('Are you sure you want to delete this conversation?')) return;

    const savedConversations = JSON.parse(localStorage.getItem('eoc_conversations') || '[]');
    const filtered = savedConversations.filter(c => c.id !== conversationId);
    localStorage.setItem('eoc_conversations', JSON.stringify(filtered));

    loadConversationHistory();

    if (currentConversationId === conversationId) {
        startNewChat();
    }
}

// Debug helper
function debugConversationHistory() {
    console.log('=== DEBUG CONVERSATION HISTORY ===');
    const savedConversations = JSON.parse(localStorage.getItem('eoc_conversations') || '[]');
    console.log('Saved conversations:', savedConversations);
    console.log('Current session ID:', currentSessionId);
    console.log('Current conversation ID:', currentConversationId);

    const chatContainer = document.getElementById('chat-container');
    const messages = chatContainer ? Array.from(chatContainer.children) : [];
    console.log('Current chat messages:', messages.length);

    loadConversationHistory();
    alert(`Found ${savedConversations.length} conversations. Current chat has ${messages.length} messages.`);
}

// Clear ALL local data
function clearAllData() {
    if (!confirm('Are you sure you want to clear ALL conversation data? This cannot be undone.')) return;

    localStorage.removeItem('eoc_conversations');
    localStorage.removeItem('eoc_conversation');
    localStorage.removeItem('eoc_session_id');

    const chatContainer = document.getElementById('chat-container');
    if (chatContainer) chatContainer.innerHTML = '';

    currentSessionId = 'session-' + Date.now();
    currentConversationId = 'conv-' + Date.now();
    localStorage.setItem('eoc_session_id', currentSessionId);

    loadConversationHistory();
    addMessage('🧹 All data cleared. Starting fresh!', 'assistant');
    console.log('All data cleared');
}

// Clear current conversation only
function clearConversation() {
    saveCurrentConversation();

    const chatContainer = document.getElementById('chat-container');
    if (chatContainer) chatContainer.innerHTML = '';

    // Clear uploaded files
    uploadedFiles = [];
    displayUploadedFiles();

    localStorage.removeItem('eoc_conversation');

    addMessage('🗑️ Conversation history cleared', 'assistant');

    currentSessionId = 'session-' + Date.now();
    currentConversationId = 'conv-' + Date.now();
    localStorage.setItem('eoc_session_id', currentSessionId);
    console.log('New session created:', currentSessionId);
}

// =========================
// Health Check (n8n)
// =========================

async function checkSystemHealth() {
    try {
        let statusIndicator = document.getElementById('statusIndicator');
        if (!statusIndicator) {
            statusIndicator = document.createElement('div');
            statusIndicator.id = 'statusIndicator';
            statusIndicator.className = 'status-indicator';
            document.body.appendChild(statusIndicator);
        }

        console.log('🔍 Checking n8n health...', CONFIG.webhookUrl);
        
        // Add timeout to prevent hanging
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

        const testResponse = await fetch(CONFIG.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chatInput: 'test',
                sessionId: 'health-check'
            }),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        console.log('📡 n8n health check response:', {
            status: testResponse.status,
            statusText: testResponse.statusText,
            ok: testResponse.ok,
            url: CONFIG.webhookUrl
        });

        if (testResponse.ok) {
            statusIndicator.className = 'status-indicator status-connected';
            statusIndicator.textContent = '✅ N8N Connected';
            console.log('✅ n8n is connected and working');
        } else {
            statusIndicator.className = 'status-indicator status-disconnected';
            statusIndicator.textContent = `⚠️ N8N Disconnected (${testResponse.status})`;
            console.warn('⚠️ n8n returned non-OK status:', testResponse.status, testResponse.statusText);
            
            // Try to get response text for more details
            try {
                const errorText = await testResponse.text();
                console.warn('Response body:', errorText);
            } catch (e) {
                console.warn('Could not read error response');
            }
        }
    } catch (error) {
        console.error('❌ Health check failed:', error);
        
        let statusIndicator = document.getElementById('statusIndicator');
        if (!statusIndicator) {
            statusIndicator = document.createElement('div');
            statusIndicator.id = 'statusIndicator';
            statusIndicator.className = 'status-indicator';
            document.body.appendChild(statusIndicator);
        }
        
        // Provide more specific error messages
        let errorMessage = '⚠️ N8N Disconnected';
        if (error.name === 'AbortError') {
            errorMessage = '⚠️ N8N Timeout (not responding)';
            console.error('⏱️ Request timed out after 5 seconds. Is n8n running?');
        } else if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
            errorMessage = '⚠️ N8N Not Reachable';
            console.error('🌐 Network error. Possible causes:');
            console.error('   1. n8n is not running');
            console.error('   2. Wrong webhook URL:', CONFIG.webhookUrl);
            console.error('   3. CORS issue (check n8n CORS settings)');
            console.error('   4. Firewall blocking the connection');
        } else {
            console.error('❌ Unexpected error:', error.message);
        }
        
        statusIndicator.className = 'status-indicator status-disconnected';
        statusIndicator.textContent = errorMessage;
    }
}

// Repeat health check every 30s (only if user is logged in)
setInterval(() => {
    if (document.body.classList.contains('logged-in')) {
        checkSystemHealth();
    }
}, 30000);

// =========================
// Chat / n8n Call
// =========================

async function askQuestion() {
    // Require login
    if (!document.body.classList.contains('logged-in')) {
        alert('Please sign in first.');
        return;
    }

    const ta = document.getElementById('question-input');
    if (!ta) return;

    const q = ta.value.trim();
    if (!q) return;

    ta.value = '';
    autoResize(ta);
    addMessage(q, 'user');
    const loadingId = addTypingIndicator();

    if (!currentConversationId) {
        currentConversationId = 'conv-' + Date.now();
    }

    try {
        const r = await fetch(CONFIG.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chatInput: q,
                sessionId: currentSessionId,
                conversationId: currentConversationId,
                role: currentRole || 'General User',
                email: currentUserEmail || null
            })
        });

        if (!r.ok) {
            throw new Error(`HTTP error! status: ${r.status}`);
        }

        const d = await r.json();
        const loadingEl = document.getElementById(loadingId);
        if (loadingEl) loadingEl.remove();

        let responseText = '';
        if (d.output) responseText = d.output;
        else if (d.text) responseText = d.text;
        else if (d.response) responseText = d.response;
        else if (typeof d === 'string') responseText = d;
        else responseText = JSON.stringify(d);

        addMessage(responseText, 'assistant');

        // Auto-save after exchange
        setTimeout(async () => {
            await saveCurrentConversation();
            loadConversationHistory();
        }, 800);
    } catch (error) {
        const loadingElErr = document.getElementById(loadingId);
        if (loadingElErr) loadingElErr.remove();
        console.error('Error:', error);
        addMessage('❌ Error connecting to AI service. Please check your n8n webhook URL.', 'assistant');
    }
}

// =========================
// Voice Assistant Functions
// =========================

async function startVoiceRecording() {
    try {
        // Request microphone access
        audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(audioStream);
        audioChunks = [];
        userTranscript = ''; // Reset transcript

        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) {
                audioChunks.push(event.data);
            }
        };

        mediaRecorder.onstop = sendVoiceToN8N;

        mediaRecorder.start();
        isRecording = true;

        // Start speech recognition for transcription
        startSpeechRecognition();

        // Update UI
        const micBtn = document.getElementById('micBtn');
        if (micBtn) {
            micBtn.classList.add('active');
            micBtn.title = 'Stop recording';
        }
        addMessage('🎙️ Listening...', 'user');
    } catch (error) {
        console.error('Error starting recording:', error);
        alert('❌ Could not access microphone. Please check your browser permissions.');
        isRecording = false;
    }
}

function startSpeechRecognition() {
    // Check if browser supports Web Speech API
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    finalTranscript += transcript + ' ';
                } else {
                    interimTranscript += transcript;
                }
            }

            if (finalTranscript) {
                userTranscript += finalTranscript;
            }
        };

        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            // Don't stop recording if recognition fails, just log it
        };

        recognition.onend = () => {
            // Restart recognition if still recording
            if (isRecording && recognition) {
                try {
                    recognition.start();
                } catch (e) {
                    // Recognition already started or error
                }
            }
        };

        try {
            recognition.start();
        } catch (e) {
            console.log('Speech recognition not available or already started');
        }
    } else {
        console.log('Web Speech API not supported in this browser');
    }
}

function stopSpeechRecognition() {
    if (recognition) {
        try {
            recognition.stop();
        } catch (e) {
            // Already stopped
        }
        recognition = null;
    }
}

function stopVoiceRecording() {
    if (mediaRecorder && isRecording) {
        mediaRecorder.stop();
        audioStream.getTracks().forEach(track => track.stop());
        isRecording = false;

        // Stop speech recognition
        stopSpeechRecognition();

        // Update UI
        const micBtn = document.getElementById('micBtn');
        if (micBtn) {
            micBtn.classList.remove('active');
            micBtn.title = 'Voice input';
        }
        addMessage('🛑 Processing audio...', 'user');
    }
}

async function sendVoiceToN8N() {
    try {
        console.log('🎤 Starting voice processing...');
        console.log('📦 Audio chunks:', audioChunks.length, 'chunks');
        
        const blob = new Blob(audioChunks, { type: 'audio/webm' });
        console.log('📦 Created blob:', blob.size, 'bytes');
        audioChunks = [];

        // Display transcribed user input if available
        if (userTranscript.trim()) {
            addMessage(`🎤 ${userTranscript.trim()}`, 'user');
            console.log('📝 Transcript:', userTranscript.trim());
        } else {
            addMessage('🎤 [Voice message]', 'user');
            console.log('⚠️ No transcript available');
        }

        const formData = new FormData();
        formData.append('audio', blob, 'voice.webm');

        // Show processing message
        const processingId = addTypingIndicator();

        console.log('📡 Sending to webhook:', CONFIG.voiceWebhookUrl);
        console.log('📡 Request method: POST');
        console.log('📡 Body type: FormData with audio file');
        
        const startTime = Date.now();
        const response = await fetch(CONFIG.voiceWebhookUrl, {
            method: 'POST',
            body: formData
        });
        const duration = Date.now() - startTime;
        
        console.log('📥 Response received in', duration, 'ms');
        console.log('📊 Response status:', response.status, response.statusText);
        console.log('📊 Response OK:', response.ok);

        // Remove processing indicator
        const processingEl = document.getElementById(processingId);
        if (processingEl) processingEl.remove();

        if (!response.ok) {
            const errorText = await response.text();
            console.error('❌ HTTP Error:', response.status, response.statusText);
            console.error('❌ Error response:', errorText);
            
            if (response.status === 404) {
                throw new Error(`Webhook not found (404). Make sure:\n1. n8n is running\n2. Workflow is ACTIVE\n3. Using Production URL (/webhook/ not /webhook-test/)`);
            } else if (response.status === 500) {
                throw new Error(`Workflow error (500). Check n8n execution logs for details.`);
            } else {
                throw new Error(`HTTP error! status: ${response.status} - ${errorText.substring(0, 200)}`);
            }
        }

        // Stop any currently playing audio
        if (currentAudio) {
            currentAudio.pause();
            currentAudio.currentTime = 0;
            currentAudio = null;
        }

        // Check content type to see if response includes text
        const contentType = response.headers.get('content-type') || '';
        let responseText = '';
        let audioBlob = null;

        // Try to get text from response headers first
        const textHeader = response.headers.get('x-response-text') || response.headers.get('text') || response.headers.get('x-transcript');
        if (textHeader) {
            responseText = decodeURIComponent(textHeader);
        }

        // Clone response to try multiple parsing methods
        const responseClone = response.clone();

        if (contentType.includes('application/json')) {
            // Response is JSON, might contain both text and audio
            try {
                const data = await response.json();
                console.log('Voice response data:', data); // Debug log
                responseText = responseText || data.text || data.transcript || data.response || data.output || data.message || data.answer || '';
                
                // Check for audio in various formats
                if (data.audio) {
                    const audioData = data.audio;
                    if (typeof audioData === 'string' && audioData.startsWith('data:')) {
                        audioBlob = await (await fetch(audioData)).blob();
                    } else if (typeof audioData === 'string') {
                        // Base64 encoded audio
                        try {
                            const binaryString = atob(audioData);
                            const bytes = new Uint8Array(binaryString.length);
                            for (let i = 0; i < binaryString.length; i++) {
                                bytes[i] = binaryString.charCodeAt(i);
                            }
                            audioBlob = new Blob([bytes], { type: 'audio/webm' });
                        } catch (e) {
                            console.log('Could not decode base64 audio:', e);
                        }
                    }
                }
            } catch (e) {
                console.log('Could not parse JSON response, trying as text/blob:', e);
                // Try to read as text first to see if there's any text content
                try {
                    const textData = await responseClone.text();
                    // Check if it looks like JSON that failed to parse
                    if (textData.trim().startsWith('{') || textData.trim().startsWith('[')) {
                        try {
                            const parsed = JSON.parse(textData);
                            responseText = parsed.text || parsed.transcript || parsed.response || parsed.output || parsed.message || '';
                        } catch (parseError) {
                            // Not valid JSON, might be plain text
                            if (textData.length < 1000) { // Likely text if short
                                responseText = textData;
                            } else {
                                // Probably binary/audio data
                                audioBlob = await response.blob();
                            }
                        }
                    } else if (textData.length < 1000) {
                        // Short text response
                        responseText = textData;
                    } else {
                        // Probably audio blob
                        audioBlob = await response.blob();
                    }
                } catch (textError) {
                    // Can't read as text, must be binary
                    audioBlob = await response.blob();
                }
            }
        } else if (contentType.includes('text/')) {
            // Response is text
            responseText = await response.text();
        } else {
            // Response type is unknown or audio, try to read as blob
            // But first, let's check if we can peek at the response
            try {
                // Read response as array buffer first to check content
                const arrayBuffer = await responseClone.arrayBuffer();
                const uint8Array = new Uint8Array(arrayBuffer);
                
                // Check first few bytes to see if it's text/JSON
                const firstBytes = Array.from(uint8Array.slice(0, 100))
                    .map(b => String.fromCharCode(b))
                    .join('');
                
                // Check if it looks like JSON or text
                if (firstBytes.trim().startsWith('{') || firstBytes.trim().startsWith('[') || 
                    (firstBytes.length < 100 && !firstBytes.includes('\0'))) {
                    // Try to read as text
                    try {
                        const fullText = new TextDecoder().decode(uint8Array);
                        try {
                            const parsed = JSON.parse(fullText);
                            console.log('Parsed JSON from response:', parsed);
                            responseText = parsed.text || parsed.transcript || parsed.response || parsed.output || parsed.message || parsed.answer || '';
                            if (parsed.audio) {
                                const audioData = parsed.audio;
                                if (typeof audioData === 'string' && audioData.startsWith('data:')) {
                                    audioBlob = await (await fetch(audioData)).blob();
                                }
                            }
                        } catch (parseError) {
                            // Not JSON, might be plain text
                            if (fullText.length < 5000) {
                                responseText = fullText;
                            } else {
                                // Too long, probably binary
                                audioBlob = new Blob([arrayBuffer]);
                            }
                        }
                    } catch (textError) {
                        // Can't decode as text, must be binary
                        audioBlob = new Blob([arrayBuffer]);
                    }
                } else {
                    // Binary data (audio)
                    audioBlob = new Blob([arrayBuffer]);
                }
            } catch (e) {
                console.error('Error reading response:', e);
                // Fallback: try to get as blob
                audioBlob = await response.blob();
            }
        }

        // Display text response if available
        if (responseText.trim()) {
            addMessage(responseText.trim(), 'assistant');
        }

        // Play audio response if available
        if (audioBlob) {
            const audioUrl = URL.createObjectURL(audioBlob);
            const audio = new Audio(audioUrl);
            currentAudio = audio; // Store for stopping

            // Create message with audio controls if no text was shown
            let messageId = null;
            if (!responseText.trim()) {
                messageId = addMessageWithAudioControls('🔊 Playing audio response...', audio);
                currentAudioMessageId = messageId;
            }

            audio.onended = () => {
                URL.revokeObjectURL(audioUrl);
                currentAudio = null;
                if (messageId) {
                    updateAudioMessage(messageId, '✅ Audio playback completed', false);
                    currentAudioMessageId = null;
                }
            };

            audio.onerror = (error) => {
                console.error('Error playing audio:', error);
                if (messageId) {
                    updateAudioMessage(messageId, '❌ Error playing audio response', false);
                } else if (!responseText.trim()) {
                    addMessage('❌ Error playing audio response', 'assistant');
                }
                currentAudio = null;
                currentAudioMessageId = null;
            };

            try {
                await audio.play();
            } catch (playError) {
                console.error('Error starting audio playback:', playError);
                if (messageId) {
                    updateAudioMessage(messageId, '❌ Could not play audio', false);
                }
                currentAudio = null;
                currentAudioMessageId = null;
            }
        } else if (!responseText.trim()) {
            // No text and no audio - might be an error
            console.warn('⚠️ No response content received from webhook');
            console.log('📋 Content-Type:', contentType);
            console.log('📋 Response headers:', [...response.headers.entries()]);
            addMessage('⚠️ No response received from voice assistant. Check n8n workflow output and browser console.', 'assistant');
        }
        
        console.log('✅ Voice processing completed');
        console.log('📝 Response text:', responseText ? 'Yes (' + responseText.length + ' chars)' : 'No');
        console.log('🔊 Response audio:', audioBlob ? 'Yes (' + audioBlob.size + ' bytes)' : 'No');

        // Reset transcript for next recording
        userTranscript = '';

        // Auto-save conversation
        setTimeout(async () => {
            await saveCurrentConversation();
            loadConversationHistory();
        }, 800);

    } catch (error) {
        console.error('❌ Error sending voice to n8n:', error);
        console.error('❌ Error details:', {
            message: error.message,
            stack: error.stack,
            name: error.name
        });
        
        let errorMessage = '❌ Error connecting to voice assistant. ';
        
        if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
            errorMessage += '\n\nCannot connect to n8n. Please check:\n';
            errorMessage += '1. n8n is running on http://localhost:5678\n';
            errorMessage += '2. Workflow is ACTIVE (toggle ON in n8n)\n';
            errorMessage += '3. Webhook URL is correct\n';
            errorMessage += '4. No firewall blocking the connection';
        } else if (error.message.includes('404')) {
            errorMessage += '\n\nWebhook not found. Make sure:\n';
            errorMessage += '1. Workflow is ACTIVE in n8n\n';
            errorMessage += '2. Using Production URL (not Test URL)\n';
            errorMessage += '3. Webhook path matches: e56f82d0-74f2-49f3-b541-d5d6a5d840ce';
        } else {
            errorMessage += error.message;
        }
        
        addMessage(errorMessage, 'assistant');
        userTranscript = ''; // Reset on error
    }
}

// =========================
// Audio Control Functions
// =========================

function stopCurrentAudio() {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        if (currentAudioMessageId) {
            updateAudioMessage(currentAudioMessageId, '⏹️ Audio stopped', false);
        }
        currentAudio = null;
        currentAudioMessageId = null;
    }
}

function addMessageWithAudioControls(msg, audioElement) {
    const c = document.getElementById('chat-container');
    if (!c) return null;

    const d = document.createElement('div');
    const messageId = 'msg-' + Date.now();
    d.id = messageId;
    d.className = 'message assistant-message audio-playing-message';

    const msgContent = document.createElement('span');
    msgContent.className = 'audio-message-text';
    msgContent.textContent = msg;

    const stopBtn = document.createElement('button');
    stopBtn.className = 'audio-stop-btn';
    stopBtn.title = 'Stop audio playback';
    stopBtn.setAttribute('aria-label', 'Stop audio playback');
    stopBtn.onclick = () => {
        stopCurrentAudio();
    };
    
    // Add SVG stop icon
    stopBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>
        </svg>
        <span>Stop</span>
    `;

    d.appendChild(msgContent);
    d.appendChild(stopBtn);

    c.appendChild(d);
    c.scrollTop = c.scrollHeight;

    return messageId;
}

function updateAudioMessage(messageId, newText, showStopButton) {
    const messageEl = document.getElementById(messageId);
    if (!messageEl) return;

    if (showStopButton) {
        // Update text but keep stop button
        const textSpan = messageEl.querySelector('.audio-message-text');
        if (textSpan) {
            textSpan.textContent = newText;
        }
    } else {
        // Remove stop button and update text, remove audio-playing class
        const stopBtn = messageEl.querySelector('.audio-stop-btn');
        if (stopBtn) {
            stopBtn.remove();
        }
        messageEl.classList.remove('audio-playing-message');
        messageEl.innerHTML = formatAssistantMessage(newText);
    }
}

// =========================
// UI Helpers
// =========================

function autoResize(t) {
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
}

function addTypingIndicator() {
    const c = document.getElementById('chat-container');
    if (!c) return;

    const d = document.createElement('div');
    const id = 'msg-' + Date.now();
    d.id = id;
    d.className = 'message assistant-message typing';
    d.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
    c.appendChild(d);
    c.scrollTop = c.scrollHeight;
    return id;
}

function handleKeyPress(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        askQuestion();
    }
}

function addMessage(msg, type) {
    const c = document.getElementById('chat-container');
    if (!c) return;

    const settings = getSettings();
    const d = document.createElement('div');
    d.id = 'msg-' + Date.now();
    d.className = 'message ' + (type === 'user' ? 'user-message' : 'assistant-message');

    let formattedMsg = msg;
    if (type === 'assistant') {
        formattedMsg = formatAssistantMessage(msg);
    } else {
        formattedMsg = formattedMsg.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        formattedMsg = formattedMsg.replace(/\*(.*?)\*/g, '<em>$1</em>');
        formattedMsg = formattedMsg.replace(/\n/g, '<br>');
    }

    // Add timestamp if enabled
    if (settings.showTimestamps) {
        const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const timestampEl = document.createElement('div');
        timestampEl.className = 'message-timestamp';
        timestampEl.style.cssText = 'font-size: 11px; color: #6b7280; margin-top: 4px; opacity: 0.7;';
        timestampEl.textContent = timestamp;
    d.innerHTML = formattedMsg;
        d.appendChild(timestampEl);
    } else {
        d.innerHTML = formattedMsg;
    }

    c.appendChild(d);
    
    // Auto-scroll if enabled
    if (settings.autoScroll) {
    c.scrollTop = c.scrollHeight;
    }

    saveConversationToStorage(msg, type);
    return d.id;
}

// Format assistant Markdown-ish text to HTML
function formatAssistantMessage(msg) {
    let formatted = msg;

    formatted = formatted.replace(/### (.*?)(\n|$)/g, '<h3>$1</h3>');
    formatted = formatted.replace(/## (.*?)(\n|$)/g, '<h2>$1</h2>');
    formatted = formatted.replace(/^# (.*?)(\n|$)/gm, '<h1>$1</h1>');

    formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');

    formatted = formatted.replace(/^(\d+)\.\s+(.*?)$/gm, '<li>$2</li>');
    formatted = formatted.replace(/^[-•]\s+(.*?)$/gm, '<li>$1</li>');

    formatted = formatted.replace(/(<li>.*<\/li>)/gs, function(match) {
        return '<ul>' + match + '</ul>';
    });

    formatted = formatted.replace(/\n/g, '<br>');
    formatted = formatted.replace(/<br><br>/g, '</p><p>');
    formatted = '<p>' + formatted + '</p>';
    formatted = formatted.replace(/<p><\/p>/g, '');
    formatted = formatted.replace(/<p><br><\/p>/g, '');

    return formatted;
}

// Store a simple linear conversation log (backup)
function saveConversationToStorage(msg, type) {
    const conversation = JSON.parse(localStorage.getItem('eoc_conversation') || '[]');
    conversation.push({
        message: msg,
        type: type,
        timestamp: new Date().toISOString()
    });
    localStorage.setItem('eoc_conversation', JSON.stringify(conversation));
}

// Optional: restore that linear log into UI
function loadConversationFromStorage() {
    const conversation = JSON.parse(localStorage.getItem('eoc_conversation') || '[]');
    const chatContainer = document.getElementById('chat-container');
    if (!chatContainer) return;

    chatContainer.innerHTML = '';
    conversation.forEach(msg => {
        addMessageToDisplay(msg.message, msg.type);
    });
}

function addMessageToDisplay(msg, type) {
    const c = document.getElementById('chat-container');
    if (!c) return;

    const settings = getSettings();
    const d = document.createElement('div');
    d.id = 'msg-' + Date.now();
    d.className = 'message ' + (type === 'user' ? 'user-message' : 'assistant-message');

    let formattedMsg = msg;
    if (type === 'assistant') {
        formattedMsg = formatAssistantMessage(msg);
    } else {
        formattedMsg = formattedMsg.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        formattedMsg = formattedMsg.replace(/\*(.*?)\*/g, '<em>$1</em>');
        formattedMsg = formattedMsg.replace(/\n/g, '<br>');
    }

    // Add timestamp if enabled
    if (settings.showTimestamps) {
        const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const timestampEl = document.createElement('div');
        timestampEl.className = 'message-timestamp';
        timestampEl.style.cssText = 'font-size: 11px; color: #6b7280; margin-top: 4px; opacity: 0.7;';
        timestampEl.textContent = timestamp;
    d.innerHTML = formattedMsg;
        d.appendChild(timestampEl);
    } else {
        d.innerHTML = formattedMsg;
    }

    c.appendChild(d);
    
    // Auto-scroll if enabled
    if (settings.autoScroll) {
    c.scrollTop = c.scrollHeight;
    }
    
    return d.id;
}

// =========================
// Logout
// =========================

function logoutUser() {
    localStorage.removeItem('eoc_user');
    document.body.classList.remove('logged-in');
    window.location.reload();
}

// =========================
// Google Sign-In
// =========================

function initializeGoogleSignIn() {
    const buttonContainer = document.getElementById('googleSignInButton');
    if (!buttonContainer) {
        console.error('Google Sign-In button container not found');
        return;
    }

    if (typeof google === 'undefined' || !google.accounts) {
        console.log('Google Sign-In library not loaded yet, retrying...');
        setTimeout(initializeGoogleSignIn, 500);
        return;
    }

    // Check if client ID is configured
    if (!CONFIG.googleClientId || CONFIG.googleClientId.includes('YOUR_GOOGLE_CLIENT_ID')) {
        console.warn('Google Client ID not configured. Please update CONFIG.googleClientId in index.js');
        // Show fallback button
        const fallback = document.getElementById('googleSignInFallback');
        if (fallback) {
            fallback.style.display = 'block';
            fallback.querySelector('button').onclick = function() {
                alert('Google Sign-In is not configured yet.\n\nPlease:\n1. Get a Google OAuth Client ID from https://console.cloud.google.com/apis/credentials\n2. Update CONFIG.googleClientId in index.js with your Client ID');
            };
        }
        return;
    }

    try {
        google.accounts.id.initialize({
            client_id: CONFIG.googleClientId,
            callback: handleGoogleSignIn
        });

        google.accounts.id.renderButton(
            buttonContainer,
            {
                theme: 'outline',
                size: 'large',
                width: '100%',
                text: 'signin_with',
                locale: 'en'
            }
        );
        console.log('Google Sign-In button rendered successfully');
    } catch (error) {
        console.error('Error initializing Google Sign-In:', error);
        buttonContainer.innerHTML = '<button type="button" class="login-button" style="background: #4285f4;" disabled>⚠️ Google Sign-In Error</button>';
    }
}

async function handleGoogleSignIn(response) {
    try {
        // Decode the JWT token
        const payload = JSON.parse(atob(response.credential.split('.')[1]));
        const email = payload.email;
        const name = payload.name;
        const picture = payload.picture;

        console.log('Google Sign-In successful:', email);

        // Check if user exists in SQL Server
        try {
            const response = await fetch(`${CONFIG.apiUrl}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: email,
                    role: null, // Will be retrieved from database
                    auth_method: 'google'
                })
            });

            const data = await response.json();

            if (response.ok && data.success) {
                // User exists, log them in
                const userData = {
                    id: data.user.id,
                    email: email,
                    role: data.user.role,
                    name: name,
                    picture: picture,
                    auth_method: 'google'
                };

                localStorage.setItem('eoc_user', JSON.stringify(userData));
                currentRole = data.user.role;
                currentUserEmail = email;

                // Hide login page and show main app
                const loginPage = document.getElementById('loginPage');
                const appGrid = document.getElementById('appGrid');
                
                if (loginPage) {
                    loginPage.style.display = 'none';
                }
                if (appGrid) {
                    appGrid.style.display = 'grid';
                }

                document.body.classList.add('logged-in');

                const greetEl = document.querySelector('.greet');
                if (greetEl) {
                    greetEl.textContent = 'Hello ' + currentRole + '!';
                }

                // Check n8n health after login (for chat functionality)
                checkSystemHealth();
                
                // Initialize session management
                initializeSessionManagement();
                return;
            } else {
                // User doesn't exist, show role selection modal
                googleUserData = {
                    email: email,
                    name: name,
                    picture: picture,
                    auth_method: 'google'
                };
                openGoogleRoleModal();
            }
        } catch (error) {
            console.warn('Could not check user in SQL Server:', error);
            // Fallback: check localStorage
            const storedUsers = getStoredUsers();
            const existingUser = storedUsers.find(u => u.email === email);

            if (existingUser) {
                const userData = {
                    email: email,
                    role: existingUser.role,
                    name: name,
                    picture: picture,
                    auth_method: 'google'
                };

                localStorage.setItem('eoc_user', JSON.stringify(userData));
                currentRole = existingUser.role;
                currentUserEmail = email;

                document.body.classList.add('logged-in');

                const greetEl = document.querySelector('.greet');
                if (greetEl) {
                    greetEl.textContent = 'Hello ' + currentRole + '!';
                }

                checkSystemHealth();
                
                // Initialize session management
                initializeSessionManagement();
            } else {
                // New user, show role selection modal
                googleUserData = {
                    email: email,
                    name: name,
                    picture: picture,
                    auth_method: 'google'
                };
                openGoogleRoleModal();
            }
        }
    } catch (error) {
        console.error('Error handling Google Sign-In:', error);
        alert('Error signing in with Google. Please try again.');
    }
}

function openGoogleRoleModal() {
    const modal = document.getElementById('googleRoleModal');
    if (modal) {
        modal.style.display = 'flex';
    }
}

function closeGoogleRoleModal() {
    const modal = document.getElementById('googleRoleModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

async function completeGoogleSignup(e) {
    e.preventDefault();

    if (!googleUserData) {
        alert('Error: Google sign-in data not found. Please try again.');
        return;
    }

    const role = document.getElementById('googleRoleSelect')?.value;
    if (!role) {
        alert('Please select your role.');
        return;
    }

    // Create user object
    const newUser = {
        email: googleUserData.email,
        role: role,
        name: googleUserData.name,
        picture: googleUserData.picture,
        password: null, // No password for Google auth
        signup_date: new Date().toISOString(),
        last_active: new Date().toISOString(),
        status: 'active',
        auth_method: 'google'
    };

    // Save to SQL Server via backend API
    try {
        const response = await fetch(`${CONFIG.apiUrl}/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: newUser.email,
                password: null, // No password for Google auth
                role: role,
                name: newUser.name,
                auth_method: 'google'
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Google signup failed');
        }

        // Save to localStorage for current session (without password)
        const userData = {
            id: data.user.id,
            email: data.user.email,
            role: data.user.role,
            name: newUser.name,
            picture: newUser.picture,
            signup_date: data.user.signup_date,
            last_active: data.user.last_active,
            auth_method: 'google'
        };
        localStorage.setItem('eoc_user', JSON.stringify(userData));

        console.log('✅ Google user saved to SQL Server:', newUser.email);
    } catch (error) {
        console.error('Google signup error:', error);
        alert('❌ Google signup failed: ' + error.message + '\n\nMake sure the backend server is running on port 3000.');
        return;
    }

    // Close modal and log in
    closeGoogleRoleModal();
    currentRole = role;
    currentUserEmail = newUser.email;

    // Hide login page and show main app
    const loginPage = document.getElementById('loginPage');
    const appGrid = document.getElementById('appGrid');
    
    if (loginPage) {
        loginPage.style.display = 'none';
    }
    if (appGrid) {
        appGrid.style.display = 'grid';
    }

    document.body.classList.add('logged-in');

    const greetEl = document.querySelector('.greet');
    if (greetEl) {
        greetEl.textContent = 'Hello ' + currentRole + '!';
    }

    const sidebarRoleSelect = document.getElementById('roleSelect');
    if (sidebarRoleSelect) {
        sidebarRoleSelect.value = currentRole;
    }
    
    // Check n8n health after Google signup/login (for chat functionality)
    checkSystemHealth();
    
    // Initialize session management
    initializeSessionManagement();
}

// =========================
// Password Recovery
// =========================

let recoveryEmail = '';
let recoveryRole = '';

function openPasswordRecovery() {
    const modal = document.getElementById('passwordRecoveryModal');
    if (modal) {
        modal.style.display = 'flex';
        resetRecoveryForm();
    }
}

function closePasswordRecovery() {
    const modal = document.getElementById('passwordRecoveryModal');
    if (modal) {
        modal.style.display = 'none';
        resetRecoveryForm();
    }
}

function resetRecoveryForm() {
    recoveryEmail = '';
    recoveryRole = '';
    
    const step1 = document.getElementById('recoveryStep1');
    const success = document.getElementById('recoverySuccess');
    
    if (step1) step1.style.display = 'block';
    if (success) success.style.display = 'none';
    
    const verifyForm = document.getElementById('recoveryVerifyForm');
    if (verifyForm) verifyForm.reset();
}

// =========================
// Voice Assistant Loader
// =========================

function openVoiceAssistant() {
    const loader = document.getElementById('voiceAssistantLoader');
    const frame = document.getElementById('voiceAssistantFrame');
    
    if (loader && frame) {
        // Set the iframe source to voice-assistant.html
        // Path is relative to index.html location (aiAgent_updated/aiAgent_updated/)
        frame.src = '../voice-assistant.html';
        loader.style.display = 'flex';
        document.body.style.overflow = 'hidden'; // Prevent background scroll
        
        // Add ESC key listener to close
        const handleEscKey = (e) => {
            if (e.key === 'Escape' || e.keyCode === 27) {
                closeVoiceAssistant();
                document.removeEventListener('keydown', handleEscKey);
            }
        };
        document.addEventListener('keydown', handleEscKey);
        
        console.log('✅ Voice assistant loader opened');
    }
}

function closeVoiceAssistant() {
    const loader = document.getElementById('voiceAssistantLoader');
    const frame = document.getElementById('voiceAssistantFrame');
    
    if (loader && frame) {
        loader.style.display = 'none';
        frame.src = ''; // Clear iframe to stop any running processes
        document.body.style.overflow = ''; // Restore scroll
        
        console.log('✅ Voice assistant loader closed');
    }
}

async function verifyRecoveryIdentity(e) {
    e.preventDefault();
    
    const email = document.getElementById('recoveryEmail')?.value.trim();
    const role = document.getElementById('recoveryRole')?.value;
    
    if (!email || !role) {
        alert('Please enter both email and role.');
        return;
    }
    
    // Check if user exists in the database via API
    try {
        const response = await fetch(`${CONFIG.apiUrl}/password-recovery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: email,
                role: role
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            // Show the error message from the API
            alert(data.message || 'Password recovery request failed. Please verify your email and role are correct.');
            return;
        }

        // Success - user exists and request was submitted
        console.log('✅ Password recovery request saved to SQL Server');
        
        // Store for reference
        recoveryEmail = email;
        recoveryRole = role;
        
        // Also save to localStorage for admin page (backup)
        const recoveryRequest = {
            email: email,
            role: role,
            timestamp: new Date().toISOString(),
            status: 'pending'
        };
        
        let recoveryRequests = [];
        try {
            const stored = localStorage.getItem('eoc_password_recovery_requests');
            if (stored) {
                recoveryRequests = JSON.parse(stored);
            }
        } catch (e) {
            recoveryRequests = [];
        }
        
        // Check if request already exists
        const existingIndex = recoveryRequests.findIndex(r => r.email === email && r.status === 'pending');
        if (existingIndex >= 0) {
            recoveryRequests[existingIndex] = recoveryRequest;
        } else {
            recoveryRequests.push(recoveryRequest);
        }
        
        localStorage.setItem('eoc_password_recovery_requests', JSON.stringify(recoveryRequests));
        
        // Show success message
        document.getElementById('recoveryStep1').style.display = 'none';
        document.getElementById('recoverySuccess').style.display = 'block';
        
    } catch (error) {
        console.error('Error submitting password recovery request:', error);
        alert('❌ Error submitting password recovery request: ' + error.message + '\n\nMake sure the backend server is running on port 3000.');
    }
}

// Note: Password reset is now handled by admin via email notification
// This function is kept for backward compatibility but the flow now goes directly to success
async function resetPassword(e) {
    e.preventDefault();
    // This should not be called in the new flow, but kept for safety
    closePasswordRecovery();
}

// =========================
// Auth (Login / Signup)
// =========================

function setAuthMode(mode) {
    authMode = mode;

    const authTitle = document.getElementById('authTitle');
    const authSubtitle = document.getElementById('authSubtitle');
    const authSubmitBtn = document.getElementById('authSubmitBtn');
    const authToggleText = document.getElementById('authToggleText');
    const authToggleBtn = document.getElementById('toggleAuthMode');

    if (!authTitle || !authSubtitle || !authSubmitBtn || !authToggleText || !authToggleBtn) return;

    if (mode === 'signup') {
        authTitle.textContent = 'Create your EOC account';
        authSubtitle.textContent = 'Enter your role, email, and a new password to create your account.';
        authSubmitBtn.textContent = 'Create account';
        authToggleText.textContent = 'Already have an account?';
        authToggleBtn.textContent = 'Log in';
    } else {
        authTitle.textContent = 'Innomergence EOC AI';
        authSubtitle.textContent = 'Sign in with your EOC role, email, and password to continue.';
        authSubmitBtn.textContent = 'Sign in';
        authToggleText.textContent = 'Don’t have an account?';
        authToggleBtn.textContent = 'Create account';
    }
}

// =========================
// File Upload Functions
// =========================

function addFileToUploadList(file) {
    // Create a unique ID for the file
    const fileId = 'file-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
    
    // Store file data with loading state
    const fileData = {
        id: fileId,
        file: file,
        name: file.name,
        size: file.size,
        type: file.type,
        isLoading: true,
        progress: 0
    };
    
    uploadedFiles.push(fileData);
    displayUploadedFiles();
    
    // Upload file to n8n webhook
    uploadFileToN8N(fileId);
}

function uploadFileToN8N(fileId) {
    const fileData = uploadedFiles.find(f => f.id === fileId);
    if (!fileData) return;
    
    const file = fileData.file;
    const formData = new FormData();
    
    // Append file to FormData
    formData.append('file', file);
    
    // Optionally add metadata
    formData.append('fileName', file.name);
    formData.append('fileType', file.type);
    formData.append('fileSize', file.size);
    formData.append('sessionId', currentSessionId || 'default-session');
    formData.append('userId', currentUserEmail || 'anonymous');
    formData.append('role', currentRole || 'General User');
    
    // Use XMLHttpRequest for progress tracking
    const xhr = new XMLHttpRequest();
    
    // Track upload progress
    xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
            const percentComplete = (e.loaded / e.total) * 100;
            fileData.progress = Math.min(percentComplete, 99);
            updateFileItemProgress(fileId, fileData.progress, true);
        }
    });
    
    // Handle successful upload
    xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
            // Success
            fileData.isLoading = false;
            fileData.progress = 100;
            fileData.uploaded = true;
            
            try {
                const response = xhr.responseText;
                fileData.response = response;
                console.log('✅ File uploaded successfully:', fileData.name, response);
                
                // Try to parse JSON response
                let jsonResponse = null;
                try {
                    jsonResponse = JSON.parse(response);
                    fileData.responseData = jsonResponse;
                } catch (e) {
                    // Not JSON, that's okay
                    console.log('Response is not JSON, treating as text');
                }
                
                // Check for response webhook URL or response message
                handleUploadResponse(fileId, jsonResponse || response, fileData);
                
            } catch (e) {
                console.error('Error processing response:', e);
                // Still show success and try to handle response
                handleUploadResponse(fileId, xhr.responseText, fileData);
            }
            
            updateFileItemProgress(fileId, 100, false);
            
            // Refresh display to show success state
            setTimeout(() => {
                displayUploadedFiles();
            }, 500);
            
        } else {
            // Error response
            handleUploadError(fileId, xhr.status, xhr.responseText);
        }
    });
    
    // Handle upload errors
    xhr.addEventListener('error', () => {
        handleUploadError(fileId, 0, 'Network error occurred');
    });
    
    xhr.addEventListener('abort', () => {
        handleUploadError(fileId, 0, 'Upload was cancelled');
    });
    
    // Open and send request
    xhr.open('POST', CONFIG.fileUploadWebhookUrl, true);
    
    // Send FormData
    xhr.send(formData);
    
    console.log('📤 Uploading file to n8n:', fileData.name, CONFIG.fileUploadWebhookUrl);
}

function handleUploadResponse(fileId, response, fileData) {
    console.log('📥 Processing upload response:', response);
    
    // Show initial success message
    addMessage(`✅ File "${fileData.name}" uploaded successfully. Processing embeddings...`, 'assistant');
    
    // Check if response contains a response webhook URL
    let responseWebhookUrl = null;
    let responseData = null;
    
    if (typeof response === 'object' && response !== null) {
        // Check for response webhook URL in various possible formats
        responseWebhookUrl = response.responseWebhookUrl || 
                           response.webhookUrl || 
                           response.callbackUrl ||
                           response.responseUrl;
        
        // Check for response message
        responseData = response.message || 
                      response.response || 
                      response.data ||
                      response;
    } else if (typeof response === 'string') {
        // Try to parse as JSON
        try {
            const parsed = JSON.parse(response);
            responseWebhookUrl = parsed.responseWebhookUrl || 
                               parsed.webhookUrl || 
                               parsed.callbackUrl ||
                               parsed.responseUrl;
            responseData = parsed.message || 
                          parsed.response || 
                          parsed.data ||
                          parsed;
        } catch (e) {
            // Not JSON, treat as plain text response
            responseData = response;
        }
    }
    
    // If there's a response webhook URL, poll it
    if (responseWebhookUrl) {
        console.log('🔄 Found response webhook URL, polling:', responseWebhookUrl);
        pollResponseWebhook(responseWebhookUrl, fileId, fileData);
    } else {
        // No response webhook, check if there's a direct message
        if (responseData) {
            // Check if response contains embedding information
            const responseText = typeof responseData === 'string' 
                ? responseData 
                : JSON.stringify(responseData);
            
            // Look for embedding-related messages
            if (responseText.toLowerCase().includes('embedding') || 
                responseText.toLowerCase().includes('vector') ||
                responseText.toLowerCase().includes('processed')) {
                // Display the response message
                addMessage(responseText, 'assistant');
            } else {
                // Display generic success with response
                addMessage(`✅ Vector embeddings have been created for "${fileData.name}".\n\n${responseText}`, 'assistant');
            }
        } else {
            // No immediate response, wait a bit and then show default message
            // This handles cases where the response webhook might be called asynchronously
            setTimeout(() => {
                // Check if we've already received a response
                if (!fileData.embeddingsMessageShown) {
                    addMessage(`✅ Vector embeddings have been created for "${fileData.name}". The file is now ready for use.`, 'assistant');
                    fileData.embeddingsMessageShown = true;
                }
            }, 3000);
        }
    }
}

function pollResponseWebhook(webhookUrl, fileId, fileData, attempt = 1, maxAttempts = 30) {
    console.log(`🔄 Polling response webhook (attempt ${attempt}/${maxAttempts}):`, webhookUrl);
    
    // Show loading indicator
    if (attempt === 1) {
        const loadingId = addTypingIndicator();
        fileData.pollingLoadingId = loadingId;
    }
    
    // Determine if we should use GET or POST
    // Try GET first, if it fails with 405 (Method Not Allowed), try POST
    const fetchOptions = {
        method: 'GET',
        headers: {
            'Accept': 'application/json'
        }
    };
    
    fetch(webhookUrl, fetchOptions)
    .then(response => {
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        return response.text();
    })
    .then(responseText => {
        console.log('📥 Response webhook response:', responseText);
        
        // Remove loading indicator
        if (fileData.pollingLoadingId) {
            const loadingEl = document.getElementById(fileData.pollingLoadingId);
            if (loadingEl) loadingEl.remove();
            fileData.pollingLoadingId = null;
        }
        
        // Try to parse response
        let responseData = null;
        try {
            responseData = JSON.parse(responseText);
        } catch (e) {
            responseData = responseText;
        }
        
        // Check if embeddings are ready
        const isReady = checkEmbeddingsReady(responseData);
        
        if (isReady) {
            // Embeddings are ready, display message
            displayEmbeddingsMessage(responseData, fileData);
        } else if (attempt < maxAttempts) {
            // Not ready yet, poll again after delay
            setTimeout(() => {
                pollResponseWebhook(webhookUrl, fileId, fileData, attempt + 1, maxAttempts);
            }, 2000); // Poll every 2 seconds
        } else {
            // Max attempts reached
            addMessage(`⏱️ Timeout waiting for embeddings response for "${fileData.name}". The file may still be processing.`, 'assistant');
        }
    })
    .catch(error => {
        console.error('❌ Error polling response webhook:', error);
        
        // If GET failed with 405, try POST
        if (attempt === 1 && (error.message.includes('405') || error.message.includes('Method Not Allowed'))) {
            console.log('🔄 GET not allowed, trying POST...');
            fetch(webhookUrl, {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    fileId: fileId,
                    fileName: fileData.name,
                    sessionId: currentSessionId
                })
            })
            .then(response => {
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                }
                return response.text();
            })
            .then(responseText => {
                // Remove loading indicator
                if (fileData.pollingLoadingId) {
                    const loadingEl = document.getElementById(fileData.pollingLoadingId);
                    if (loadingEl) loadingEl.remove();
                    fileData.pollingLoadingId = null;
                }
                
                // Process response
                let responseData = null;
                try {
                    responseData = JSON.parse(responseText);
                } catch (e) {
                    responseData = responseText;
                }
                
                const isReady = checkEmbeddingsReady(responseData);
                if (isReady) {
                    displayEmbeddingsMessage(responseData, fileData);
                } else if (attempt < maxAttempts) {
                    setTimeout(() => {
                        pollResponseWebhook(webhookUrl, fileId, fileData, attempt + 1, maxAttempts);
                    }, 2000);
                } else {
                    addMessage(`⏱️ Timeout waiting for embeddings response for "${fileData.name}". The file may still be processing.`, 'assistant');
                }
            })
            .catch(postError => {
                console.error('❌ POST also failed:', postError);
                // Remove loading indicator
                if (fileData.pollingLoadingId) {
                    const loadingEl = document.getElementById(fileData.pollingLoadingId);
                    if (loadingEl) loadingEl.remove();
                    fileData.pollingLoadingId = null;
                }
                
                if (attempt < maxAttempts) {
                    setTimeout(() => {
                        pollResponseWebhook(webhookUrl, fileId, fileData, attempt + 1, maxAttempts);
                    }, 2000);
                } else {
                    addMessage(`❌ Could not retrieve embeddings status for "${fileData.name}". ${postError.message}`, 'assistant');
                }
            });
            return;
        }
        
        // Remove loading indicator
        if (fileData.pollingLoadingId) {
            const loadingEl = document.getElementById(fileData.pollingLoadingId);
            if (loadingEl) loadingEl.remove();
            fileData.pollingLoadingId = null;
        }
        
        if (attempt < maxAttempts) {
            // Retry after delay
            setTimeout(() => {
                pollResponseWebhook(webhookUrl, fileId, fileData, attempt + 1, maxAttempts);
            }, 2000);
        } else {
            // Max attempts reached
            addMessage(`❌ Could not retrieve embeddings status for "${fileData.name}". ${error.message}`, 'assistant');
        }
    });
}

function checkEmbeddingsReady(responseData) {
    if (!responseData) return false;
    
    const responseText = typeof responseData === 'string' 
        ? responseData.toLowerCase() 
        : JSON.stringify(responseData).toLowerCase();
    
    // Check for completion indicators
    const readyIndicators = [
        'ready',
        'complete',
        'completed',
        'done',
        'finished',
        'success',
        'embedding',
        'embeddings created',
        'vector',
        'processed'
    ];
    
    const notReadyIndicators = [
        'processing',
        'pending',
        'in progress',
        'waiting',
        'queued'
    ];
    
    // Check if response indicates ready
    const hasReadyIndicator = readyIndicators.some(indicator => 
        responseText.includes(indicator)
    );
    
    // Check if response indicates not ready
    const hasNotReadyIndicator = notReadyIndicators.some(indicator => 
        responseText.includes(indicator)
    );
    
    // If it has ready indicator and no not-ready indicator, consider it ready
    if (hasReadyIndicator && !hasNotReadyIndicator) {
        return true;
    }
    
    // Check for status fields
    if (typeof responseData === 'object' && responseData !== null) {
        const status = responseData.status || responseData.state || responseData.statusCode;
        if (status === 'completed' || status === 'ready' || status === 'success' || status === 200) {
            return true;
        }
    }
    
    return false;
}

function displayEmbeddingsMessage(responseData, fileData) {
    let message = '';
    
    if (typeof responseData === 'string') {
        message = responseData;
    } else if (typeof responseData === 'object' && responseData !== null) {
        // Extract message from response object
        message = responseData.message || 
                 responseData.response || 
                 responseData.text ||
                 responseData.data ||
                 JSON.stringify(responseData);
    } else {
        message = String(responseData);
    }
    
    // Format the message
    let formattedMessage = '';
    
    // Check if message already contains embedding information
    const messageLower = message.toLowerCase();
    if (messageLower.includes('embedding') || messageLower.includes('vector')) {
        formattedMessage = message;
    } else {
        // Add embedding context
        formattedMessage = `✅ Vector embeddings have been created for "${fileData.name}".\n\n${message}`;
    }
    
    // Display the message
    addMessage(formattedMessage, 'assistant');
    fileData.embeddingsMessageShown = true;
    console.log('✅ Embeddings message displayed:', formattedMessage);
}

function handleUploadError(fileId, statusCode, errorMessage) {
    const fileData = uploadedFiles.find(f => f.id === fileId);
    if (!fileData) return;
    
    fileData.isLoading = false;
    fileData.progress = 0;
    fileData.error = true;
    fileData.errorMessage = errorMessage;
    
    console.error('❌ File upload failed:', fileData.name, statusCode, errorMessage);
    
    // Update display to show error
    updateFileItemProgress(fileId, 0, false);
    
    // Show error message
    let errorMsg = `❌ Failed to upload "${fileData.name}"`;
    if (statusCode === 500) {
        errorMsg += '\n\nInternal Server Error - Check n8n workflow logs';
    } else if (statusCode === 404) {
        errorMsg += '\n\nWebhook not found - Verify webhook URL';
    } else if (statusCode === 413) {
        errorMsg += '\n\nFile too large';
    } else if (statusCode > 0) {
        errorMsg += `\n\nHTTP Error: ${statusCode}`;
    } else {
        errorMsg += '\n\nNetwork error - Check connection';
    }
    
    addMessage(errorMsg, 'assistant');
    
    // Refresh display to show error state
    displayUploadedFiles();
}

function displayUploadedFiles() {
    const fileListContainer = document.getElementById('file-list-container');
    const fileList = document.getElementById('file-list');
    
    if (!fileListContainer || !fileList) return;
    
    if (uploadedFiles.length === 0) {
        fileListContainer.style.display = 'none';
        return;
    }
    
    fileListContainer.style.display = 'block';
    fileList.innerHTML = '';
    
    uploadedFiles.forEach((fileData, index) => {
        const fileItem = document.createElement('div');
        fileItem.className = 'file-item';
        fileItem.setAttribute('data-file-id', fileData.id);
        
        // Get file icon based on type
        const fileIcon = getFileIcon(fileData.type);
        
        // Format file size
        const fileSize = formatFileSize(fileData.size);
        
        // Show loading state, error state, or completed state
        let statusHTML = '';
        if (fileData.error) {
            statusHTML = `<span class="file-error-indicator">⚠️ Upload failed</span>`;
            fileItem.classList.add('file-error');
        } else if (fileData.isLoading) {
            statusHTML = `
                <div class="file-upload-progress">
                    <div class="progress-bar-container">
                        <div class="progress-bar" style="width: ${fileData.progress}%"></div>
                    </div>
                    <span class="progress-text">${Math.round(fileData.progress)}%</span>
                </div>
            `;
        } else if (fileData.uploaded) {
            statusHTML = `<span style="font-size: 11px; color: #10b981; margin-top: 4px;">✅ Uploaded</span>`;
        }
        
        fileItem.innerHTML = `
            <div class="file-item-info">
                <span class="file-icon">${fileIcon}</span>
                <div class="file-details">
                    <span class="file-name" title="${fileData.name}">${fileData.name}</span>
                    <span class="file-size">${fileSize}</span>
                    ${statusHTML}
                </div>
            </div>
            <button class="file-delete-btn" onclick="removeFile('${fileData.id}')" title="Remove file" ${fileData.isLoading ? 'disabled' : ''}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 6L6 18M6 6l12 12"/>
                </svg>
            </button>
        `;
        
        fileList.appendChild(fileItem);
    });
}

function updateFileItemProgress(fileId, progress, isLoading) {
    const fileItem = document.querySelector(`[data-file-id="${fileId}"]`);
    if (!fileItem) return;
    
    const progressBar = fileItem.querySelector('.progress-bar');
    const progressText = fileItem.querySelector('.progress-text');
    const deleteBtn = fileItem.querySelector('.file-delete-btn');
    
    if (progressBar) {
        progressBar.style.width = progress + '%';
    }
    
    if (progressText) {
        progressText.textContent = Math.round(progress) + '%';
    }
    
    if (deleteBtn) {
        deleteBtn.disabled = isLoading;
        if (isLoading) {
            deleteBtn.style.opacity = '0.5';
            deleteBtn.style.cursor = 'not-allowed';
        } else {
            deleteBtn.style.opacity = '1';
            deleteBtn.style.cursor = 'pointer';
        }
    }
    
    // If upload is complete, remove progress bar after a short delay
    if (!isLoading && progress >= 100) {
        setTimeout(() => {
            const fileData = uploadedFiles.find(f => f.id === fileId);
            if (fileData) {
                displayUploadedFiles();
            }
        }, 500);
    }
}

function removeFile(fileId) {
    uploadedFiles = uploadedFiles.filter(f => f.id !== fileId);
    displayUploadedFiles();
}

function getFileIcon(fileType) {
    if (fileType.startsWith('image/')) {
        return '🖼️';
    } else if (fileType.includes('pdf')) {
        return '📄';
    } else if (fileType.includes('word') || fileType.includes('document')) {
        return '📝';
    } else if (fileType.includes('excel') || fileType.includes('spreadsheet')) {
        return '📊';
    } else if (fileType.includes('zip') || fileType.includes('archive')) {
        return '📦';
    } else if (fileType.includes('video')) {
        return '🎥';
    } else if (fileType.includes('audio')) {
        return '🎵';
    } else {
        return '📎';
    }
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// Make removeFile globally available
window.removeFile = removeFile;

// =========================
// DOMContentLoaded: Wire everything
// =========================

document.addEventListener('DOMContentLoaded', function () {
    // Core init
    initializeSession();
    loadConversationHistory();
    
    // Only check n8n health when user is logged in and might use chat
    // checkSystemHealth() will be called after successful login

    const loginForm = document.getElementById('loginForm');
    const loginRole = document.getElementById('loginRole');
    const loginEmail = document.getElementById('loginEmail');
    const loginPassword = document.getElementById('loginPassword');

    const authToggleBtn = document.getElementById('toggleAuthMode');

    const greetEl = document.querySelector('.greet');
    const sidebarRoleSelect = document.getElementById('roleSelect');

    // Default mode
    setAuthMode('login');
    
    // Reset role dropdown to default on page load
    if (loginRole) {
        loginRole.value = '';
        loginRole.selectedIndex = 0;
        // Update color to show placeholder style
        loginRole.style.color = '#6b7280';
    }
    
    // Update select color when user selects an option
    if (loginRole) {
        loginRole.addEventListener('change', function() {
            if (this.value === '') {
                this.style.color = '#6b7280';
            } else {
                this.style.color = '#111827';
            }
        });
    }

    // Toggle login/signup
    if (authToggleBtn) {
        authToggleBtn.addEventListener('click', function () {
            setAuthMode(authMode === 'login' ? 'signup' : 'login');
        });
    }

    // Forgot password button
    const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
    if (forgotPasswordBtn) {
        forgotPasswordBtn.addEventListener('click', openPasswordRecovery);
    }

    // Password recovery forms
    const recoveryVerifyForm = document.getElementById('recoveryVerifyForm');
    if (recoveryVerifyForm) {
        recoveryVerifyForm.addEventListener('submit', verifyRecoveryIdentity);
    }

    // Google role form
    const googleRoleForm = document.getElementById('googleRoleForm');
    if (googleRoleForm) {
        googleRoleForm.addEventListener('submit', completeGoogleSignup);
    }

    // Close Google role modal when clicking outside
    const googleRoleModal = document.getElementById('googleRoleModal');
    if (googleRoleModal) {
        googleRoleModal.addEventListener('click', function(e) {
            if (e.target === googleRoleModal) {
                closeGoogleRoleModal();
            }
        });
    }

    // Initialize Google Sign-In (with delay to ensure script is loaded)
    setTimeout(() => {
        initializeGoogleSignIn();
    }, 1000);

    // Close modal when clicking outside
    const recoveryModal = document.getElementById('passwordRecoveryModal');
    if (recoveryModal) {
        recoveryModal.addEventListener('click', function(e) {
            if (e.target === recoveryModal) {
                closePasswordRecovery();
            }
        });
    }

    // Restore previously saved user (auto-login on refresh)
    const savedUserRaw = localStorage.getItem('eoc_user');
    if (savedUserRaw) {
        try {
            const u = JSON.parse(savedUserRaw);
            currentUserEmail = u.email || '';
            currentRole = u.role || '';

            if (currentRole || currentUserEmail) {
                // Hide login page and show main app
                const loginPage = document.getElementById('loginPage');
                const appGrid = document.getElementById('appGrid');
                
                if (loginPage) {
                    loginPage.style.display = 'none';
                }
                if (appGrid) {
                    appGrid.style.display = 'grid';
                }
                
                document.body.classList.add('logged-in');
                if (greetEl) {
                    greetEl.textContent = currentRole
                        ? 'Hello ' + currentRole + '!'
                        : 'Hello User!';
                }
                if (sidebarRoleSelect && currentRole) {
                    sidebarRoleSelect.value = currentRole;
                }
            }
        } catch (e) {
            console.error('Failed to parse saved user:', e);
        }
    }

    // Login / Signup handling
    if (loginForm) {
        loginForm.addEventListener('submit', async function (e) {
            e.preventDefault();

            const role = loginRole ? loginRole.value : '';
            const email = loginEmail ? loginEmail.value.trim() : '';
            const password = loginPassword ? loginPassword.value.trim() : '';
            const authSubmitBtn = document.getElementById('authSubmitBtn');

            if (!role || !email || !password) {
                alert('Please fill in role, email, and password.');
                return;
            }

            // Disable button and show loading state
            if (authSubmitBtn) {
                authSubmitBtn.disabled = true;
                const originalText = authSubmitBtn.textContent;
                authSubmitBtn.textContent = 'Please wait...';
                authSubmitBtn.style.opacity = '0.7';
                authSubmitBtn.style.cursor = 'not-allowed';
            }

            if (authMode === 'signup') {
                if (password.length < 4) {
                    alert('Password must be at least 4 characters.');
                    return;
                }

                try {
                    // Save to SQL Server via backend API
                    const response = await fetch(`${CONFIG.apiUrl}/signup`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            email: email,
                            password: password,
                            role: role,
                            auth_method: 'email'
                        })
                    });

                    const data = await response.json();

                    if (!response.ok || !data.success) {
                        throw new Error(data.message || 'Signup failed');
                    }

                    // Save to localStorage for current session (without password)
                    const userData = {
                        id: data.user.id,
                        email: data.user.email,
                        role: data.user.role,
                        signup_date: data.user.signup_date,
                        last_active: data.user.last_active
                    };
                    localStorage.setItem('eoc_user', JSON.stringify(userData));

                    console.log('✅ User saved to SQL Server:', email);

                    // Clear password field
                    loginPassword.value = '';

                    alert('✅ Account created! Please log in with your email and password.');
                    setAuthMode('login');
                } catch (error) {
                    console.error('Signup error:', error);
                    alert('❌ Signup failed: ' + error.message + '\n\nMake sure the backend server is running on port 3000.');
                } finally {
                    // Re-enable button
                    if (authSubmitBtn) {
                        authSubmitBtn.disabled = false;
                        authSubmitBtn.textContent = authMode === 'signup' ? 'Create account' : 'Sign in';
                        authSubmitBtn.style.opacity = '1';
                        authSubmitBtn.style.cursor = 'pointer';
                    }
                }
                    return;
            } else {
                // LOGIN mode
                try {
                    const response = await fetch(`${CONFIG.apiUrl}/login`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            email: email,
                            password: password,
                            role: role
                        })
                    });

                    const data = await response.json();

                    if (!response.ok || !data.success) {
                        throw new Error(data.message || 'Login failed');
                    }

                    // Save user data to localStorage (without password)
                    const { password: _, ...userWithoutPassword } = data.user;
                    localStorage.setItem('eoc_user', JSON.stringify(userWithoutPassword));

                    // Set current user
                    currentRole = data.user.role;
                    currentUserEmail = data.user.email;

                    // Check n8n health after login (for chat functionality)
                    checkSystemHealth();

                    // Hide login page and show main app
                    const loginPage = document.getElementById('loginPage');
                    const appGrid = document.getElementById('appGrid');
                    
                    if (loginPage) {
                        loginPage.style.display = 'none';
                    }
                    if (appGrid) {
                        appGrid.style.display = 'grid';
                    }
                    
                    document.body.classList.add('logged-in');

                    if (greetEl) {
                        greetEl.textContent = 'Hello ' + currentRole + '!';
                    }
                    if (sidebarRoleSelect) {
                        sidebarRoleSelect.value = currentRole;
                    }
                    
                    // Initialize session management
                    initializeSessionManagement();
                } catch (error) {
                    console.error('Login error:', error);
                    alert('❌ Login failed: ' + error.message + '\n\nMake sure the backend server is running on port 3000.');
                } finally {
                    // Re-enable button
                    if (authSubmitBtn) {
                        authSubmitBtn.disabled = false;
                        authSubmitBtn.textContent = authMode === 'signup' ? 'Create account' : 'Sign in';
                        authSubmitBtn.style.opacity = '1';
                        authSubmitBtn.style.cursor = 'pointer';
                    }
                }
            }
        });
    }

    // Sidebar toggle
    const pillToggle = document.getElementById('pillToggle');
const appGrid   = document.getElementById('appGrid');

if (pillToggle && appGrid) {
    pillToggle.addEventListener('click', () => {
        appGrid.classList.toggle('open');
        console.log('Sidebar toggled. open =', appGrid.classList.contains('open'));
    });
}
    // Attach button
    const attachBtn = document.getElementById('attachBtn');
    if (attachBtn) {
        attachBtn.addEventListener('click', () => {
            const fileInput = document.getElementById('fileInput');
            if (fileInput) fileInput.click();
        });
    }

    // File input changes
    const fileInput = document.getElementById('fileInput');
    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            const files = Array.from(e.target.files);
            if (files.length > 0) {
                files.forEach(file => {
                    addFileToUploadList(file);
                });
                // Reset file input to allow selecting the same file again
                fileInput.value = '';
            }
        });
    }

    // Mic button - Voice Assistant
    const micBtn = document.getElementById('micBtn');
    if (micBtn) {
        micBtn.addEventListener('click', () => {
            // Require login
            if (!document.body.classList.contains('logged-in')) {
                alert('Please sign in first to use voice assistant.');
                return;
            }

            // Open voice assistant as single page loader
            openVoiceAssistant();
        });
    }

    // Send button
    const sendBtn = document.getElementById('sendBtn');
    if (sendBtn) {
        sendBtn.addEventListener('click', askQuestion);
    }

    // Sidebar role selector
    if (sidebarRoleSelect) {
        sidebarRoleSelect.addEventListener('change', function () {
            const role = this.value;
            currentRole = role || '';

            if (greetEl) {
                greetEl.textContent = role ? 'Hello ' + role + '!' : 'Hello User!';
            }

            // Update saved user’s role if exists
            const saved = localStorage.getItem('eoc_user');
            if (saved) {
                try {
                    const u = JSON.parse(saved);
                    u.role = currentRole;
                    localStorage.setItem('eoc_user', JSON.stringify(u));
                } catch (e) {
                    localStorage.setItem('eoc_user', JSON.stringify({
                        role: currentRole,
                        email: currentUserEmail,
                        password: ''
                    }));
                }
            }
        });
    }

    // Textarea auto-resize
    const textarea = document.getElementById('question-input');
    if (textarea) {
        autoResize(textarea);
        textarea.addEventListener('input', () => autoResize(textarea));
        textarea.addEventListener('keydown', handleKeyPress);
    }

    // Load saved settings on page load
    loadSettings();
});


// =========================
// Settings Functions
// =========================

// Default settings
const DEFAULT_SETTINGS = {
    theme: 'auto',
    showTimestamps: false,
    autoScroll: true
};

// Open settings modal
function openSettings() {
    const modal = document.getElementById('settingsModal');
    if (modal) {
        modal.style.display = 'flex';
        loadSettings(); // Refresh settings display
        
        // Close modal when clicking outside
        modal.addEventListener('click', function(e) {
            if (e.target === modal) {
                closeSettings();
            }
        });
    }
}

// Close settings modal
function closeSettings() {
    const modal = document.getElementById('settingsModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Load settings from localStorage and apply them
function loadSettings() {
    const saved = localStorage.getItem('eoc_settings');
    const settings = saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
    console.log('Loading settings:', settings);

    // Apply theme
    if (document.getElementById('themeSelect')) {
        document.getElementById('themeSelect').value = settings.theme || 'auto';
        applyTheme(settings.theme || 'auto');
    }

    // Apply checkboxes
    const checkboxes = ['showTimestamps', 'autoScroll'];
    checkboxes.forEach(key => {
        const checkbox = document.getElementById(key);
        if (checkbox) {
            checkbox.checked = settings[key] !== undefined ? settings[key] : DEFAULT_SETTINGS[key];
        }
    });
    
    // Refresh timestamps on existing messages if setting is enabled
    if (settings.showTimestamps) {
        setTimeout(() => refreshMessageTimestamps(), 100);
    }
}

// Save settings to localStorage
function saveSettings(settings) {
    localStorage.setItem('eoc_settings', JSON.stringify(settings));
}

// Get current settings
function getSettings() {
    const saved = localStorage.getItem('eoc_settings');
    return saved ? JSON.parse(saved) : { ...DEFAULT_SETTINGS };
}

// Update a single setting
function updateSetting(key, value) {
    console.log('Updating setting:', key, 'to', value);
    const settings = getSettings();
    settings[key] = value;
    saveSettings(settings);
    console.log('Settings saved:', settings);
    
    // Apply the setting immediately
    if (key === 'theme') {
        applyTheme(value);
    } else if (key === 'showTimestamps') {
        // Refresh existing messages to show/hide timestamps
        refreshMessageTimestamps();
    }
}

// Refresh timestamps on existing messages
function refreshMessageTimestamps() {
    const settings = getSettings();
    console.log('Refreshing timestamps, showTimestamps:', settings.showTimestamps);
    const chatContainer = document.getElementById('chat-container');
    if (!chatContainer) {
        console.log('Chat container not found');
        return;
    }
    
    const messages = chatContainer.querySelectorAll('.message');
    console.log('Found', messages.length, 'messages to update');
    
    messages.forEach(msg => {
        // Remove existing timestamp if any
        const existingTimestamp = msg.querySelector('.message-timestamp');
        if (existingTimestamp) {
            existingTimestamp.remove();
        }
        
        // Add timestamp if setting is enabled
        if (settings.showTimestamps) {
            const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const timestampEl = document.createElement('div');
            timestampEl.className = 'message-timestamp';
            timestampEl.style.cssText = 'font-size: 11px; color: #6b7280; margin-top: 4px; opacity: 0.7;';
            timestampEl.textContent = timestamp;
            msg.appendChild(timestampEl);
        }
    });
}

// Apply theme
function applyTheme(theme) {
    console.log('Applying theme:', theme);
    const body = document.body;
    body.classList.remove('theme-light', 'theme-dark');
    
    if (theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        body.classList.add('theme-dark');
        document.documentElement.style.colorScheme = 'dark';
        console.log('Dark theme applied');
    } else {
        body.classList.add('theme-light');
        document.documentElement.style.colorScheme = 'light';
        console.log('Light theme applied');
    }
}

// Update theme
function updateTheme(theme) {
    updateSetting('theme', theme);
    applyTheme(theme);
}


// Logout function
function logoutUser() {
    // Clear user data
    localStorage.removeItem('eoc_user');
    localStorage.removeItem(CURRENT_USER_KEY);
    
    // Hide app and show login page
    const appGrid = document.getElementById('appGrid');
    const loginPage = document.getElementById('loginPage');
    
    if (appGrid) appGrid.style.display = 'none';
    if (loginPage) loginPage.style.display = 'flex';
    
    document.body.classList.remove('logged-in');
    
    // Reset state
    currentRole = '';
    currentUserEmail = '';
    currentSessionId = null;
    currentConversationId = null;
    
    console.log('User logged out');
}

// Get formatted conversation text
function getConversationText() {
    const chatContainer = document.getElementById('chat-container');
    if (!chatContainer) {
        return '';
    }
    
    const messages = chatContainer.querySelectorAll('.message');
    if (messages.length === 0) {
        return '';
    }
    
    let conversationText = 'Chat Conversation\n';
    conversationText += '='.repeat(50) + '\n';
    conversationText += `Date: ${new Date().toLocaleString()}\n`;
    conversationText += `User: ${currentUserEmail || 'User'}\n`;
    conversationText += `Role: ${currentRole || 'N/A'}\n`;
    conversationText += '='.repeat(50) + '\n\n';
    
    messages.forEach(msg => {
        const isUser = msg.classList.contains('user-message');
        const role = isUser ? 'User' : 'Assistant';
        const content = msg.textContent || msg.innerText || '';
        const timestamp = msg.querySelector('.message-timestamp')?.textContent || '';
        
        conversationText += `[${role}]${timestamp ? ' ' + timestamp : ''}\n`;
        conversationText += content.trim() + '\n\n';
    });
    
    return conversationText;
}

// Print conversation
function printConversation() {
    const conversationText = getConversationText();
    
    if (!conversationText || conversationText.length < 100) {
        alert('No conversation to print.');
        return;
    }
    
    // Create a new window for printing
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        alert('Please allow popups to print the conversation.');
        return;
    }
    
    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Chat Conversation</title>
            <style>
                @media print {
                    body { margin: 0; padding: 20px; }
                }
                body {
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    max-width: 800px;
                    margin: 0 auto;
                    padding: 20px;
                }
                h1 {
                    border-bottom: 2px solid #333;
                    padding-bottom: 10px;
                }
                .message-block {
                    margin: 15px 0;
                    padding: 10px;
                    border-left: 3px solid #2563eb;
                    background: #f9fafb;
                }
                .user-message {
                    border-left-color: #1e40af;
                    background: #dbeafe;
                }
                .role {
                    font-weight: bold;
                    color: #2563eb;
                    margin-bottom: 5px;
                }
                .timestamp {
                    font-size: 11px;
                    color: #6b7280;
                    margin-left: 10px;
                }
                .content {
                    white-space: pre-wrap;
                }
            </style>
        </head>
        <body>
            <h1>Chat Conversation</h1>
            <p><strong>Date:</strong> ${new Date().toLocaleString()}</p>
            <p><strong>User:</strong> ${currentUserEmail || 'User'}</p>
            <p><strong>Role:</strong> ${currentRole || 'N/A'}</p>
            <hr>
    `);
    
    // Format messages for print
    const chatContainer = document.getElementById('chat-container');
    const messages = chatContainer.querySelectorAll('.message');
    
    messages.forEach(msg => {
        const isUser = msg.classList.contains('user-message');
        const role = isUser ? 'User' : 'Assistant';
        const content = msg.textContent || msg.innerText || '';
        const timestamp = msg.querySelector('.message-timestamp')?.textContent || '';
        
        printWindow.document.write(`
            <div class="message-block ${isUser ? 'user-message' : ''}">
                <div class="role">${role}${timestamp ? '<span class="timestamp">' + timestamp + '</span>' : ''}</div>
                <div class="content">${content.replace(/\n/g, '<br>')}</div>
            </div>
        `);
    });
    
    printWindow.document.write(`
        </body>
        </html>
    `);
    
    printWindow.document.close();
    
    // Wait for content to load, then print
    setTimeout(() => {
        printWindow.focus();
        printWindow.print();
    }, 250);
}

// Make functions globally available
window.openSettings = openSettings;
window.closeSettings = closeSettings;
window.updateSetting = updateSetting;
window.updateTheme = updateTheme;
window.printConversation = printConversation;
window.logoutUser = logoutUser;
