// =========================
// Admin Dashboard JavaScript
// =========================

const CONFIG = {
    webhookUrl: 'http://localhost:5678/webhook/806f0f29-a798-465d-965a-8c25aa3762af/chat',
    apiUrl: 'http://localhost:3000/api'
};

let allUsers = [];
let filteredUsers = [];
let passwordRecoveryRequests = [];

// =========================
// Load Users from Database API
// =========================

async function loadUsers() {
    const tableBody = document.getElementById('usersTableBody');
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="6" class="loading-row">Loading users...</td></tr>';

    try {
        // Fetch users from the database API
        const response = await fetch(`${CONFIG.apiUrl}/users`);
        
        if (!response.ok) {
            throw new Error(`Failed to load users: ${response.statusText}`);
        }

        const data = await response.json();
        
        if (data.success && data.users) {
            // Update allUsers with data from database
            allUsers = data.users.map(user => ({
                id: user.id,
                email: user.email,
                role: user.role,
                name: user.name,
                signup_date: user.signup_date,
                last_active: user.last_active,
                status: user.status || 'active',
                auth_method: user.auth_method
            }));

            // Also update localStorage as backup
            localStorage.setItem('eoc_users', JSON.stringify(allUsers));
        } else {
            console.error('Invalid response format:', data);
            // Fallback to localStorage if API fails
            loadUsersFromLocalStorage();
        }
    } catch (error) {
        console.error('Error loading users from API:', error);
        // Fallback to localStorage if API fails
        loadUsersFromLocalStorage();
    }

    filteredUsers = [...allUsers];
    displayUsers();
    updateStats();
}

// Load users from localStorage
function loadUsersFromLocalStorage() {
    const stored = localStorage.getItem('eoc_users');
    if (stored) {
        try {
            allUsers = JSON.parse(stored);
        } catch (e) {
            console.error('Error parsing stored users:', e);
            allUsers = [];
        }
    } else {
        allUsers = [];
    }
}

function getStoredUsers() {
    return JSON.parse(localStorage.getItem('eoc_users') || '[]');
}

// =========================
// Display Users
// =========================

function displayUsers() {
    const tableBody = document.getElementById('usersTableBody');
    if (!tableBody) return;

    if (filteredUsers.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="6" class="loading-row">No users found</td></tr>';
        return;
    }

    tableBody.innerHTML = '';

    filteredUsers.forEach(user => {
        const row = document.createElement('tr');
        
        const signupDate = user.signup_date 
            ? new Date(user.signup_date).toLocaleDateString('en-US', { 
                year: 'numeric', 
                month: 'short', 
                day: 'numeric' 
            })
            : 'N/A';
        
        const lastActive = user.last_active 
            ? new Date(user.last_active).toLocaleDateString('en-US', { 
                year: 'numeric', 
                month: 'short', 
                day: 'numeric' 
            })
            : 'Never';

        const status = user.status || 'active';
        const statusClass = status === 'active' ? 'status-active' : 'status-inactive';

        row.innerHTML = `
            <td><strong>${escapeHtml(user.email || 'N/A')}</strong></td>
            <td>${escapeHtml(user.role || 'N/A')}</td>
            <td>${signupDate}</td>
            <td>${lastActive}</td>
            <td><span class="status-badge ${statusClass}">${status}</span></td>
            <td class="actions-cell">
                <button class="btn-danger" onclick="deleteUser('${user.email}', event)">Delete</button>
            </td>
        `;

        tableBody.appendChild(row);
    });
}

// =========================
// Filter Users
// =========================

function filterUsers() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;

    const query = searchInput.value.toLowerCase().trim();
    
    if (!query) {
        filteredUsers = [...allUsers];
    } else {
        filteredUsers = allUsers.filter(user => {
            const email = (user.email || '').toLowerCase();
            const role = (user.role || '').toLowerCase();
            return email.includes(query) || role.includes(query);
        });
    }

    displayUsers();
    updateStats();
}

// =========================
// Update Statistics
// =========================

function updateStats() {
    const totalUsers = allUsers.length;
    const today = new Date().toDateString();
    
    const activeToday = allUsers.filter(user => {
        if (!user.last_active) return false;
        return new Date(user.last_active).toDateString() === today;
    }).length;

    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const newThisWeek = allUsers.filter(user => {
        if (!user.signup_date) return false;
        return new Date(user.signup_date) >= weekAgo;
    }).length;

    const uniqueRoles = new Set(allUsers.map(u => u.role).filter(Boolean)).size;

    document.getElementById('totalUsers').textContent = totalUsers;
    document.getElementById('activeUsers').textContent = activeToday;
    document.getElementById('newUsers').textContent = newThisWeek;
    document.getElementById('totalRoles').textContent = uniqueRoles;
}

// =========================
// Delete User
// =========================

async function deleteUser(email, event) {
    event.stopPropagation();
    
    if (!confirm(`Are you sure you want to delete user: ${email}?`)) {
        return;
    }

    // Delete from SQL Server via backend API
    try {
        const response = await fetch(`${CONFIG.apiUrl}/users/${encodeURIComponent(email)}`, {
            method: 'DELETE'
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Failed to delete user');
        }

        console.log('User deleted from SQL Server:', email);
    } catch (error) {
        console.error('Error deleting user from SQL Server:', error);
        alert('❌ Failed to delete user: ' + error.message);
        return;
    }

    // Remove from local arrays
    allUsers = allUsers.filter(u => u.email !== email);
    filteredUsers = filteredUsers.filter(u => u.email !== email);

    // Update localStorage
    const stored = getStoredUsers();
    const updated = stored.filter(u => u.email !== email);
    localStorage.setItem('eoc_users', JSON.stringify(updated));

    displayUsers();
    updateStats();
}

// =========================
// Refresh Users
// =========================

function refreshUsers() {
    loadUsers();
}

// =========================
// Export Users
// =========================

function exportUsers() {
    if (allUsers.length === 0) {
        alert('No users to export');
        return;
    }

    // CSV Header
    const headers = ['Email', 'Role', 'Signup Date', 'Last Active', 'Status'];
    const rows = allUsers.map(user => [
        user.email || '',
        user.role || '',
        user.signup_date ? new Date(user.signup_date).toLocaleDateString() : '',
        user.last_active ? new Date(user.last_active).toLocaleDateString() : '',
        user.status || 'active'
    ]);

    const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `eoc_users_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

function exportUsersJSON() {
    if (allUsers.length === 0) {
        alert('No users to export');
        return;
    }

    const jsonContent = JSON.stringify(allUsers, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `eoc_users_${new Date().toISOString().split('T')[0]}.json`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// =========================
// Utility Functions
// =========================

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// =========================
// Password Recovery Requests
// =========================

async function loadPasswordRecoveryRequests() {
    const tableBody = document.getElementById('recoveryTableBody');
    if (!tableBody) return;

    tableBody.innerHTML = '<tr><td colspan="5" class="loading-row">Loading recovery requests...</td></tr>';

    try {
        const response = await fetch(`${CONFIG.apiUrl}/password-recovery/requests`);
        
        if (!response.ok) {
            throw new Error(`Failed to load recovery requests: ${response.statusText}`);
        }

        const data = await response.json();
        
        if (data.success && data.requests) {
            passwordRecoveryRequests = data.requests;
            displayRecoveryRequests();
        } else {
            tableBody.innerHTML = '<tr><td colspan="5" class="loading-row">No recovery requests found</td></tr>';
        }
    } catch (error) {
        console.error('Error loading recovery requests:', error);
        tableBody.innerHTML = '<tr><td colspan="5" class="loading-row">Error loading recovery requests</td></tr>';
    }
}

function displayRecoveryRequests() {
    const tableBody = document.getElementById('recoveryTableBody');
    if (!tableBody) return;

    if (passwordRecoveryRequests.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="5" class="loading-row">No pending recovery requests</td></tr>';
        return;
    }

    tableBody.innerHTML = '';

    passwordRecoveryRequests.forEach(request => {
        const row = document.createElement('tr');
        
        const requestedDate = request.requested_at 
            ? new Date(request.requested_at).toLocaleDateString('en-US', { 
                year: 'numeric', 
                month: 'short', 
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            })
            : 'N/A';

        const status = request.status || 'pending';
        let statusClass = 'status-active';
        let statusText = status;
        if (status === 'approved') {
            statusClass = 'status-warning';
            statusText = 'Email Sent';
        } else if (status === 'completed') {
            statusClass = 'status-inactive';
            statusText = 'Completed';
        }

        row.innerHTML = `
            <td><strong>${escapeHtml(request.email || 'N/A')}</strong></td>
            <td>${escapeHtml(request.role || 'N/A')}</td>
            <td>${requestedDate}</td>
            <td><span class="status-badge ${statusClass}">${statusText}</span></td>
            <td class="actions-cell">
                ${status === 'pending' 
                    ? `<button class="btn-primary" onclick="approvePasswordRecovery(${request.id}, '${escapeHtml(request.email)}')">Approve & Send Email</button>`
                    : status === 'approved'
                    ? `<span style="color: #64748b;">Email sent - Waiting for user</span>`
                    : `<span style="color: #64748b;">Completed</span>`
                }
            </td>
        `;

        tableBody.appendChild(row);
    });
}

async function approvePasswordRecovery(recoveryId, email) {
    if (!confirm(`Approve password recovery request for ${email}?\n\nThis will send a password reset email to the user.`)) {
        return;
    }

    try {
        const response = await fetch(`${CONFIG.apiUrl}/approve-password-recovery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                recoveryId: recoveryId
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Failed to approve recovery request');
        }

        if (data.emailSent) {
            alert('✅ Password reset email sent successfully!\n\nThe user will receive an email with a link to reset their password.');
        } else {
            alert('⚠️ Recovery request approved, but email could not be sent.\n\nPlease check email configuration.');
        }
        
        // Reload recovery requests to update status
        loadPasswordRecoveryRequests();
    } catch (error) {
        console.error('Error approving password recovery:', error);
        alert('❌ Failed to approve recovery request: ' + error.message);
    }
}


// =========================
// Initialize on Load
// =========================

document.addEventListener('DOMContentLoaded', function() {
    loadUsers();
    loadPasswordRecoveryRequests();
    
    // Auto-refresh every 30 seconds
    setInterval(loadUsers, 30000);
    setInterval(loadPasswordRecoveryRequests, 30000);
});

