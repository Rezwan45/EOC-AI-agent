// =========================
// Node.js Backend Server for SQL Server Integration
// =========================

const express = require('express');
const sql = require('mssql');
const cors = require('cors');
const bcrypt = require('bcrypt');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

// Load configuration from config.json
let config = {};
try {
    const configFile = fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8');
    config = JSON.parse(configFile);
    console.log('✅ Configuration loaded from config.json');
} catch (error) {
    console.error('❌ Error loading config.json:', error.message);
    process.exit(1);
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // Serve static files

// =========================
// Email Configuration
// =========================

let emailTransporter = null;

function initEmailTransporter() {
    const emailSettings = config.EmailSettings;
    if (!emailSettings || !emailSettings.SmtpHost) {
        console.warn('⚠️ Email settings not configured. Email functionality will be disabled.');
        return null;
    }

    try {
        const transporter = nodemailer.createTransport({
            host: emailSettings.SmtpHost,
            port: parseInt(emailSettings.SmtpPort) || 587,
            secure: false, // true for 465, false for other ports
            auth: {
                user: emailSettings.SmtpUser,
                pass: emailSettings.SmtpPassword
            }
        });

        console.log('✅ Email transporter configured');
        return transporter;
    } catch (error) {
        console.error('❌ Error configuring email transporter:', error.message);
        return null;
    }
}

// Initialize email transporter
emailTransporter = initEmailTransporter();

// Email sending function
async function sendEmail(to, subject, html, text) {
    if (!emailTransporter) {
        console.warn('⚠️ Email transporter not available. Email not sent.');
        return { success: false, message: 'Email service not configured' };
    }

    const emailSettings = config.EmailSettings;
    if (!emailSettings) {
        return { success: false, message: 'Email settings not configured' };
    }

    try {
        // Format the "from" field with name and email
        const fromName = emailSettings.FromName || 'EOC AI Agent';
        const fromEmail = emailSettings.FromEmail || emailSettings.SmtpUser;
        const fromAddress = `${fromName} <${fromEmail}>`;
        
        const mailOptions = {
            from: fromAddress,
            to: to,
            subject: subject,
            html: html,
            text: text || html.replace(/<[^>]*>/g, '') // Strip HTML for text version
        };

        const info = await emailTransporter.sendMail(mailOptions);
        console.log('✅ Email sent successfully:', info.messageId);
        return { success: true, messageId: info.messageId };
    } catch (error) {
        console.error('❌ Error sending email:', error.message);
        return { success: false, message: error.message };
    }
}

// Parse connection string and convert to mssql config format
function parseConnectionString(connectionString) {
    const config = {
        options: {
            encrypt: false,
            trustServerCertificate: false,
            enableArithAbort: true
        },
        pool: {
            max: 10,
            min: 0,
            idleTimeoutMillis: 30000
        }
    };

    // Parse connection string parameters
    const params = connectionString.split(';').reduce((acc, param) => {
        const [key, value] = param.split('=').map(s => s.trim());
        if (key && value) {
            acc[key.toLowerCase()] = value;
        }
        return acc;
    }, {});

    // Map connection string parameters to mssql config
    if (params['data source']) {
        // Handle server name with optional port (e.g., "SERVER\INSTANCE,1433" or "SERVER\INSTANCE")
        const dataSource = params['data source'];
        if (dataSource.includes(',') && !isNaN(parseInt(dataSource.split(',')[1]))) {
            // Port is specified in connection string (e.g., "SERVER\INSTANCE,1433")
            const parts = dataSource.split(',');
            config.server = parts[0].trim();
            config.port = parseInt(parts[1].trim());
        } else {
            config.server = dataSource;
        }
    }
    if (params['initial catalog']) {
        config.database = params['initial catalog'];
    }
    
    // Handle authentication
    const useIntegratedSecurity = params['integrated security'] && params['integrated security'].toLowerCase() === 'true';
    if (useIntegratedSecurity) {
        // Windows Authentication - explicitly do NOT set user/password
        // mssql will use Windows Authentication when user/password are not provided
        delete config.user;
        delete config.password;
        // Explicitly set integratedSecurity option for Windows Authentication
        config.options.integratedSecurity = true;
    } else {
        // SQL Server Authentication
        config.user = params['user id'] || process.env.DB_USER || 'sa';
        config.password = params['password'] || process.env.DB_PASSWORD || '';
    }
    
    if (params['trust server certificate'] && params['trust server certificate'].toLowerCase() === 'true') {
        config.options.trustServerCertificate = true;
    }
    
    // Set encrypt based on trustServerCertificate for local development
    if (config.options.trustServerCertificate) {
        config.options.encrypt = false; // Usually false for local SQL Server
    }

    return config;
}

// SQL Server Configuration from config.json
const connectionString = config.ConnectionStrings?.DefaultConnection;
if (!connectionString) {
    console.error('❌ DefaultConnection not found in config.json');
    process.exit(1);
}

const sqlConfig = parseConnectionString(connectionString);

// Initialize SQL Server connection pool
let pool = null;

async function initDatabase() {
    try {
        console.log('🔄 Attempting to connect to SQL Server...');
        console.log('📋 Connection config:', JSON.stringify({ 
            server: sqlConfig.server, 
            database: sqlConfig.database,
            hasUser: !!sqlConfig.user,
            hasPassword: !!sqlConfig.password,
            trustServerCertificate: sqlConfig.options.trustServerCertificate
        }, null, 2));
        
        pool = await sql.connect(sqlConfig);
        console.log('✅ Connected to SQL Server successfully!');
        return true;
    } catch (error) {
        console.error('❌ SQL Server connection error:', error.message);
        console.error('❌ Full error details:', error);
        return false;
    }
}

// Test database connection
initDatabase();

// Helper function to ensure database connection
async function ensureDatabaseConnection() {
    if (!pool) {
        const connected = await initDatabase();
        if (!connected) {
            throw new Error('Database connection failed. Please check: 1) SQL Server is running, 2) TCP/IP is enabled, 3) SQL Server Browser service is running, 4) Firewall allows connections, 5) Server name is correct');
        }
    }
    return pool;
}

// =========================
// API Routes
// =========================

// Health check
app.get('/api/health', async (req, res) => {
    try {
        await ensureDatabaseConnection();
        res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
        res.status(500).json({ status: 'error', message: error.message });
    }
});

// Signup endpoint
app.post('/api/signup', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { email, password, role, name, auth_method = 'email' } = req.body;

        if (!email || !role) {
            return res.status(400).json({ success: false, message: 'Email and role are required' });
        }

        if (auth_method === 'email' && !password) {
            return res.status(400).json({ success: false, message: 'Password is required for email signup' });
        }

        // Check if user already exists
        const checkUser = await pool.request()
            .input('email', sql.NVarChar, email)
            .query('SELECT id FROM Users WHERE email = @email');

        if (checkUser.recordset.length > 0) {
            return res.status(409).json({ success: false, message: 'User already exists' });
        }

        // Hash password if provided
        let hashedPassword = null;
        if (password) {
            hashedPassword = await bcrypt.hash(password, 10);
        }

        // Insert new user
        const result = await pool.request()
            .input('email', sql.NVarChar, email)
            .input('password', sql.NVarChar, hashedPassword)
            .input('role', sql.NVarChar, role)
            .input('name', sql.NVarChar, name || null)
            .input('auth_method', sql.NVarChar, auth_method)
            .query(`
                INSERT INTO Users (email, password, role, name, auth_method, signup_date, last_active, status)
                OUTPUT INSERTED.id, INSERTED.email, INSERTED.role, INSERTED.signup_date, INSERTED.last_active
                VALUES (@email, @password, @role, @name, @auth_method, GETDATE(), GETDATE(), 'active')
            `);

        const newUser = result.recordset[0];
        console.log('✅ New user created:', newUser.email);

        // Send confirmation email
        if (emailTransporter) {
            const emailSubject = 'Welcome to EOC AI Agent - Account Confirmation';
            const emailHtml = `
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                        .header { background: linear-gradient(135deg, #1e293b 0%, #334155 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
                        .content { background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px; }
                        .button { display: inline-block; padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; margin-top: 20px; }
                        .footer { text-align: center; margin-top: 20px; color: #64748b; font-size: 12px; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="header">
                            <h1>Welcome to EOC AI Agent!</h1>
                        </div>
                        <div class="content">
                            <p>Hello ${name || email},</p>
                            <p>Your account has been successfully created!</p>
                            <p><strong>Account Details:</strong></p>
                            <ul>
                                <li><strong>Email:</strong> ${email}</li>
                                <li><strong>Role:</strong> ${role}</li>
                                <li><strong>Signup Date:</strong> ${new Date(newUser.signup_date).toLocaleString()}</li>
                            </ul>
                            <p>You can now log in to your account and start using the EOC AI Agent.</p>
                            <p>If you have any questions, please contact the administrator.</p>
                            <p>Best regards,<br>EOC AI Agent Team</p>
                        </div>
                        <div class="footer">
                            <p>This is an automated email. Please do not reply.</p>
                        </div>
                    </div>
                </body>
                </html>
            `;

            const emailResult = await sendEmail(email, emailSubject, emailHtml);
            if (emailResult.success) {
                console.log('✅ Confirmation email sent to:', email);
            } else {
                console.warn('⚠️ Failed to send confirmation email:', emailResult.message);
            }
        }

        res.json({
            success: true,
            message: 'User created successfully',
            user: {
                id: newUser.id,
                email: newUser.email,
                role: newUser.role,
                signup_date: newUser.signup_date,
                last_active: newUser.last_active
            }
        });
    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Login endpoint
app.post('/api/login', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { email, password, role } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: 'Email is required' });
        }

        // Get user from database
        const result = await pool.request()
            .input('email', sql.NVarChar, email)
            .query('SELECT * FROM Users WHERE email = @email');

        if (result.recordset.length === 0) {
            return res.status(401).json({ success: false, message: 'Invalid email or password' });
        }

        const user = result.recordset[0];

        // Check password if email auth
        if (user.auth_method === 'email') {
            if (!password) {
                return res.status(401).json({ success: false, message: 'Password is required for email authentication' });
            }
            if (!user.password) {
                return res.status(401).json({ success: false, message: 'Invalid email or password' });
            }

            const passwordMatch = await bcrypt.compare(password, user.password);
            if (!passwordMatch) {
                return res.status(401).json({ success: false, message: 'Invalid email or password' });
            }
        } else if (user.auth_method === 'google' && req.body.auth_method === 'google') {
            // Google auth - no password check needed
        }

        // Check role if provided
        if (role && user.role !== role) {
            return res.status(403).json({ success: false, message: 'Role mismatch' });
        }

        // Update last_active
        await pool.request()
            .input('email', sql.NVarChar, email)
            .query('UPDATE Users SET last_active = GETDATE() WHERE email = @email');

        // Return user data (without password)
        const { password: _, ...userWithoutPassword } = user;

        res.json({
            success: true,
            message: 'Login successful',
            user: userWithoutPassword
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Get all users (for admin page)
app.get('/api/users', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const result = await pool.request()
            .query(`
                SELECT 
                    id,
                    email,
                    role,
                    name,
                    auth_method,
                    signup_date,
                    last_active,
                    status
                FROM Users
                ORDER BY signup_date DESC
            `);

        res.json({
            success: true,
            users: result.recordset
        });
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Delete user
app.delete('/api/users/:email', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { email } = req.params;

        // First, delete related PasswordRecovery records to avoid foreign key constraint violation
        try {
            await pool.request()
                .input('email', sql.NVarChar, email)
                .query('DELETE FROM PasswordRecovery WHERE email = @email');
            console.log('✅ Deleted related password recovery records for:', email);
        } catch (recoveryError) {
            // If PasswordRecovery table doesn't exist or has no records, continue
            console.warn('Note: Could not delete password recovery records:', recoveryError.message);
        }

        // Then delete the user
        const result = await pool.request()
            .input('email', sql.NVarChar, email)
            .query('DELETE FROM Users WHERE email = @email');

        if (result.rowsAffected[0] === 0) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        console.log('✅ User deleted successfully:', email);
        res.json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
        console.error('Delete user error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Update user activity
app.post('/api/users/activity', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: 'Email is required' });
        }

        await pool.request()
            .input('email', sql.NVarChar, email)
            .query('UPDATE Users SET last_active = GETDATE() WHERE email = @email');

        res.json({ success: true, message: 'Activity updated' });
    } catch (error) {
        console.error('Update activity error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Password recovery request
app.post('/api/password-recovery', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { email, role } = req.body;

        if (!email || !role) {
            return res.status(400).json({ success: false, message: 'Email and role are required' });
        }

        // Check if user exists
        const userResult = await pool.request()
            .input('email', sql.NVarChar, email)
            .query('SELECT id, role FROM Users WHERE email = @email');

        if (userResult.recordset.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const user = userResult.recordset[0];
        if (user.role !== role) {
            return res.status(403).json({ success: false, message: 'Role mismatch' });
        }

        // Insert recovery request
        await pool.request()
            .input('email', sql.NVarChar, email)
            .input('role', sql.NVarChar, role)
            .query(`
                INSERT INTO PasswordRecovery (email, role, requested_at, status)
                VALUES (@email, @role, GETDATE(), 'pending')
            `);

        res.json({ success: true, message: 'Password recovery request submitted' });
    } catch (error) {
        console.error('Password recovery error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Get password recovery requests (for admin)
app.get('/api/password-recovery/requests', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const result = await pool.request()
            .query(`
                SELECT 
                    id,
                    email,
                    role,
                    requested_at,
                    status
                FROM PasswordRecovery
                WHERE status IN ('pending', 'approved')
                ORDER BY requested_at DESC
            `);

        res.json({
            success: true,
            requests: result.recordset
        });
    } catch (error) {
        console.error('Get password recovery requests error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Approve password recovery request (admin sends reset email to user)
app.post('/api/approve-password-recovery', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { recoveryId } = req.body;

        if (!recoveryId) {
            return res.status(400).json({ success: false, message: 'Recovery ID is required' });
        }

        // Get recovery request
        const recoveryResult = await pool.request()
            .input('id', sql.Int, recoveryId)
            .query('SELECT email, role, status FROM PasswordRecovery WHERE id = @id');

        if (recoveryResult.recordset.length === 0) {
            return res.status(404).json({ success: false, message: 'Recovery request not found' });
        }

        const recovery = recoveryResult.recordset[0];
        
        if (recovery.status !== 'pending') {
            return res.status(400).json({ success: false, message: 'Recovery request is not pending' });
        }

        // Get user info
        const userResult = await pool.request()
            .input('email', sql.NVarChar, recovery.email)
            .query('SELECT name, role FROM Users WHERE email = @email');

        if (userResult.recordset.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const user = userResult.recordset[0];
        const userName = user.name || recovery.email;

        // Generate reset token
        const resetToken = crypto.randomBytes(32).toString('hex');
        const tokenExpiresAt = new Date();
        tokenExpiresAt.setHours(tokenExpiresAt.getHours() + 24); // Token valid for 24 hours

        // Update recovery request with token
        // First, try to add columns if they don't exist (for convenience)
        try {
            await pool.request().query(`
                IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PasswordRecovery') AND name = 'reset_token')
                BEGIN
                    ALTER TABLE PasswordRecovery ADD reset_token NVARCHAR(255) NULL;
                END
            `);
            await pool.request().query(`
                IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PasswordRecovery') AND name = 'token_expires_at')
                BEGIN
                    ALTER TABLE PasswordRecovery ADD token_expires_at DATETIME2 NULL;
                END
            `);
        } catch (alterError) {
            console.warn('Note: Could not auto-add columns. Please run add-reset-token.sql in SSMS.');
        }

        // Update recovery request with token
        await pool.request()
            .input('id', sql.Int, recoveryId)
            .input('token', sql.NVarChar, resetToken)
            .input('expiresAt', sql.DateTime2, tokenExpiresAt)
            .query(`
                UPDATE PasswordRecovery 
                SET reset_token = @token, 
                    token_expires_at = @expiresAt,
                    status = 'approved'
                WHERE id = @id
            `);

        // Send password reset email with link
        if (emailTransporter) {
            const resetLink = `http://localhost:3000/reset-password.html?token=${resetToken}`;
            const emailSubject = 'EOC AI Agent - Reset Your Password';
            const emailHtml = `
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                        .header { background: linear-gradient(135deg, #1e293b 0%, #334155 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
                        .content { background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px; }
                        .button { display: inline-block; padding: 15px 30px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; margin: 20px 0; font-weight: bold; }
                        .button:hover { background: #1d4ed8; }
                        .info-box { background: #e0f2fe; border-left: 4px solid #2563eb; padding: 15px; margin: 20px 0; }
                        .footer { text-align: center; margin-top: 20px; color: #64748b; font-size: 12px; }
                        .warning { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; margin: 20px 0; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="header">
                            <h1>Reset Your Password</h1>
                        </div>
                        <div class="content">
                            <p>Hello ${userName},</p>
                            <p>Your password recovery request has been approved by the administrator.</p>
                            <div class="info-box">
                                <p><strong>Click the button below to reset your password:</strong></p>
                                <p style="text-align: center;">
                                    <a href="${resetLink}" class="button" style="display: inline-block; padding: 15px 30px; background: #2563eb; color: white !important; text-decoration: none; border-radius: 6px; margin: 20px 0; font-weight: bold;">Reset Password</a>
                                </p>
                                <p style="font-size: 12px; margin-top: 10px;">Or copy and paste this link into your browser:</p>
                                <p style="font-size: 11px; word-break: break-all; color: #64748b;">${resetLink}</p>
                            </div>
                            <div class="warning">
                                <p><strong>⚠️ Important:</strong></p>
                                <ul>
                                    <li>This link will expire in 24 hours</li>
                                    <li>If you did not request this password reset, please ignore this email</li>
                                    <li>For security, do not share this link with anyone</li>
                                </ul>
                            </div>
                            <p>Best regards,<br>EOC AI Agent Team</p>
                        </div>
                        <div class="footer">
                            <p>This is an automated email. Please do not reply.</p>
                        </div>
                    </div>
                </body>
                </html>
            `;

            const emailResult = await sendEmail(recovery.email, emailSubject, emailHtml);
            if (emailResult.success) {
                console.log('✅ Password reset email sent to:', recovery.email);
            } else {
                console.warn('⚠️ Failed to send password reset email:', emailResult.message);
            }
        }

        res.json({
            success: true,
            message: 'Password reset email sent successfully',
            emailSent: emailTransporter ? true : false
        });
    } catch (error) {
        console.error('Approve password recovery error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Validate reset token
app.get('/api/validate-reset-token/:token', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { token } = req.params;

        if (!token) {
            return res.status(400).json({ success: false, message: 'Token is required' });
        }

        // Check if token exists and is valid
        // Handle case where columns might not exist yet
        let result;
        try {
            result = await pool.request()
                .input('token', sql.NVarChar, token)
                .query(`
                    SELECT 
                        pr.id,
                        pr.email,
                        pr.role,
                        pr.token_expires_at,
                        pr.status
                    FROM PasswordRecovery pr
                    WHERE pr.reset_token = @token
                      AND pr.status = 'approved'
                      AND pr.token_expires_at > GETDATE()
                `);
        } catch (error) {
            // If columns don't exist, try simpler query
            if (error.message.includes('token_expires_at') || error.message.includes('reset_token')) {
                return res.status(400).json({ 
                    success: false, 
                    message: 'Database columns not set up. Please run add-reset-token.sql in SSMS first.' 
                });
            }
            throw error;
        }

        if (result.recordset.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Invalid or expired reset token' 
            });
        }

        const recovery = result.recordset[0];

        res.json({
            success: true,
            email: recovery.email,
            role: recovery.role
        });
    } catch (error) {
        console.error('Validate reset token error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Reset password with token (user resets their own password)
app.post('/api/reset-password-with-token', async (req, res) => {
    try {
        // Ensure database connection
        await ensureDatabaseConnection();

        const { token, newPassword } = req.body;

        if (!token || !newPassword) {
            return res.status(400).json({ success: false, message: 'Token and new password are required' });
        }

        if (newPassword.length < 4) {
            return res.status(400).json({ success: false, message: 'Password must be at least 4 characters' });
        }

        // Validate token and get recovery request
        let recoveryResult;
        try {
            recoveryResult = await pool.request()
                .input('token', sql.NVarChar, token)
                .query(`
                    SELECT 
                        pr.id,
                        pr.email,
                        pr.role,
                        pr.token_expires_at
                    FROM PasswordRecovery pr
                    WHERE pr.reset_token = @token
                      AND pr.status = 'approved'
                      AND pr.token_expires_at > GETDATE()
                `);
        } catch (error) {
            // If columns don't exist, return error
            if (error.message.includes('token_expires_at') || error.message.includes('reset_token')) {
                return res.status(400).json({ 
                    success: false, 
                    message: 'Database columns not set up. Please run add-reset-token.sql in SSMS first.' 
                });
            }
            throw error;
        }

        if (recoveryResult.recordset.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Invalid or expired reset token' 
            });
        }

        const recovery = recoveryResult.recordset[0];

        // Get user info
        const userResult = await pool.request()
            .input('email', sql.NVarChar, recovery.email)
            .query('SELECT name FROM Users WHERE email = @email');

        if (userResult.recordset.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const userName = userResult.recordset[0].name || recovery.email;

        // Hash the new password
        const hashedPassword = await bcrypt.hash(newPassword, 10);

        // Update password in database
        await pool.request()
            .input('email', sql.NVarChar, recovery.email)
            .input('password', sql.NVarChar, hashedPassword)
            .query('UPDATE Users SET password = @password, updated_at = GETDATE() WHERE email = @email');

        // Mark recovery request as completed
        await pool.request()
            .input('id', sql.Int, recovery.id)
            .query('UPDATE PasswordRecovery SET status = \'completed\' WHERE id = @id');

        console.log('✅ Password reset by user:', recovery.email);

        // Send confirmation email
        if (emailTransporter) {
            const emailSubject = 'EOC AI Agent - Password Reset Successful';
            const emailHtml = `
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                        .header { background: linear-gradient(135deg, #1e293b 0%, #334155 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
                        .content { background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px; }
                        .alert { background: #10b981; color: white; padding: 15px; border-radius: 6px; margin: 20px 0; }
                        .footer { text-align: center; margin-top: 20px; color: #64748b; font-size: 12px; }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="header">
                            <h1>Password Reset Successful</h1>
                        </div>
                        <div class="content">
                            <p>Hello ${userName},</p>
                            <div class="alert">
                                <strong>Your password has been successfully reset!</strong>
                            </div>
                            <p>You have successfully reset your password for your EOC AI Agent account.</p>
                            <p><strong>Account:</strong> ${recovery.email}</p>
                            <p><strong>Reset Date:</strong> ${new Date().toLocaleString()}</p>
                            <p>You can now log in to your account using your new password.</p>
                            <p><strong>Security Tip:</strong> If you did not reset your password, please contact the administrator immediately.</p>
                            <p>Best regards,<br>EOC AI Agent Team</p>
                        </div>
                        <div class="footer">
                            <p>This is an automated email. Please do not reply.</p>
                        </div>
                    </div>
                </body>
                </html>
            `;

            const emailResult = await sendEmail(recovery.email, emailSubject, emailHtml);
            if (emailResult.success) {
                console.log('✅ Password reset confirmation email sent to:', recovery.email);
            } else {
                console.warn('⚠️ Failed to send confirmation email:', emailResult.message);
            }
        }

        res.json({
            success: true,
            message: 'Password reset successfully'
        });
    } catch (error) {
        console.error('Reset password with token error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📊 Database: ${sqlConfig.server}/${sqlConfig.database}`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down server...');
    if (pool) {
        await pool.close();
        console.log('✅ Database connection closed');
    }
    process.exit(0);
});

