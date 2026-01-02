# EOC AI Agent - Admin Dashboard

A comprehensive Emergency Operations Center (EOC) AI Agent application with user management, password recovery, and email notifications.

## 📋 Table of Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Database Setup](#database-setup)
- [n8n Setup](#-n8n-setup-for-ai-chat-functionality)
- [Configuration](#configuration)
- [Running the Project](#-running-the-project)
- [Admin Access](#admin-access)
- [API Endpoints](#api-endpoints)
- [Troubleshooting](#troubleshooting)

## ✨ Features

- **AI Chat Interface**: Powered by n8n workflows for intelligent conversations
- **User Management**: Signup, login, and user administration
- **Admin Dashboard**: Secure admin panel with user statistics and management
- **Password Recovery**: Email-based password reset system
- **Email Notifications**: Automated emails for account creation and password recovery
- **Role-Based Access**: Support for multiple EOC roles
- **SQL Server Integration**: Full database integration with SQL Server
- **Conversation History**: Save and load chat conversations
- **Modern UI**: Beautiful, responsive admin dashboard

## 🔧 Prerequisites

Before running this project, make sure you have the following installed:

1. **Node.js** (v14 or higher)
   - Download from: https://nodejs.org/
   - Verify installation: `node --version`

2. **SQL Server** (SQL Server Express or higher)
   - Download from: https://www.microsoft.com/en-us/sql-server/sql-server-downloads
   - Make sure SQL Server is running

3. **SQL Server Management Studio (SSMS)** (Optional but recommended)
   - Download from: https://docs.microsoft.com/en-us/sql/ssms/download-sql-server-management-studio-ssms

4. **n8n** (for AI chat functionality)
   - Download from: https://n8n.io/
   - Or install via npm: `npm install -g n8n`
   - n8n runs on port 5678 by default

5. **Gmail Account** (for email functionality)
   - You'll need a Gmail account with App Password enabled

## 📦 Installation

1. **Navigate to the project directory:**
   
   **Important:** The project files are in a subdirectory. Make sure you navigate correctly:
   ```bash
   cd aiAgent_updated/aiAgent_updated
   ```
   
   Or if you're already in `aiAgent_updated`:
   ```bash
   cd aiAgent_updated
   ```
   
   **Verify you're in the right directory:**
   ```bash
   # You should see package.json when you list files
   dir package.json
   # Or on Linux/Mac:
   ls package.json
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

   This will install all required packages:
   - express
   - mssql
   - cors
   - bcrypt
   - nodemailer

## 🗄️ Database Setup

1. **Open SQL Server Management Studio (SSMS)**

2. **Run the database setup script:**
   - Open `database_EOC.sql` in SSMS
   - Execute the script to create the database and tables

3. **Add reset token columns (for password recovery):**
   - Open `add-reset-token.sql` in SSMS
   - Execute the script to add required columns to PasswordRecovery table

4. **Verify database connection:**
   - Make sure SQL Server is running
   - Check that TCP/IP is enabled in SQL Server Configuration Manager
   - Ensure SQL Server Browser service is running

## 🤖 n8n Setup (For AI Chat Functionality)

n8n is used for the AI chat/conversation functionality. Follow these steps to set it up:

### Install n8n

**Option 1: Using npm (Recommended)**
```bash
npm install -g n8n
```

**Option 2: Using Docker**
```bash
docker run -it --rm --name n8n -p 5678:5678 n8nio/n8n
```

**Option 3: Download Desktop App**
- Download from: https://n8n.io/download/
- Install and run the desktop application

### Start n8n

1. **Start n8n server:**
   ```bash
   n8n start
   ```

2. **Access n8n interface:**
   - Open your browser and go to: `http://localhost:5678`
   - Create an account or log in

### Import Workflow

1. **Import the workflow:**
   - In n8n, click on "Workflows" → "Import from File"
   - Select `My workflow 4.json` from the project directory
   - Or create a new workflow with a Webhook node

2. **Configure Webhook:**
   - Add a "Webhook" node to your workflow
   - Set the path to: `/webhook/806f0f29-a798-465d-965a-8c25aa3762af/chat`
   - Set HTTP Method to: `POST`
   - Save and activate the workflow

3. **Update Webhook URL (if needed):**
   - If your webhook URL is different, update it in:
     - `index.js` (line 12): `webhookUrl: 'http://localhost:5678/webhook/YOUR_WEBHOOK_ID/chat'`
     - `admin.js` (line 6): `webhookUrl: 'http://localhost:5678/webhook/YOUR_WEBHOOK_ID/chat'`

### Verify n8n is Running

1. **Check n8n status:**
   - Open: `http://localhost:5678`
   - You should see the n8n interface

2. **Test webhook connection:**
   - Open the main application (`index.html`)
   - Open browser console (F12)
   - Run: `testWebhookConnection()`
   - You should see: `✅ Webhook is working correctly!`

### n8n Workflow Requirements

The workflow should:
- Accept POST requests at the webhook endpoint
- Receive JSON with: `chatInput`, `sessionId`, `conversationId`, `role`, `email`
- Return JSON with: `output`, `text`, or `response` field containing the AI response

## ⚙️ Configuration

1. **Edit `config.json`:**

   ```json
   {
     "AllowedHosts": "*",
     "ConnectionStrings": {
       "DefaultConnection": "Data Source=YOUR_SERVER\\SQLEXPRESS;Initial Catalog=EOC;User ID=your_user;Password=your_password;Trust Server Certificate=True"
     },
     "EmailSettings": {
       "SmtpHost": "smtp.gmail.com",
       "SmtpPort": "587",
       "SmtpUser": "your-email@gmail.com",
       "SmtpPassword": "your-app-password",
       "FromEmail": "your-email@gmail.com",
       "FromName": "Innomergence Solutions"
     }
   }
   ```

2. **Update Database Connection String:**
   - Replace `YOUR_SERVER\\SQLEXPRESS` with your SQL Server instance name
   - Update `User ID` and `Password` with your SQL Server credentials
   - For Windows Authentication, use: `Integrated Security=True` instead of User ID/Password

3. **Configure Email Settings:**
   - Update `SmtpUser` with your Gmail address
   - Generate an App Password in your Google Account settings
   - Update `SmtpPassword` with the generated App Password
   - Update `FromEmail` and `FromName` as needed

## 🚀 Running the Project

### Complete Setup (All Services)

To run the full project, you need **3 services** running:

1. **SQL Server** (Database)
2. **n8n** (AI Chat Service)
3. **Node.js Server** (Backend API)

### Step-by-Step Startup

#### 1. Start SQL Server
- Make sure SQL Server is running
- Verify in Services or SQL Server Configuration Manager

#### 2. Start n8n (Terminal 1)

Open a **new terminal** and run:
```bash
n8n start
```

You should see:
```
n8n ready on 0.0.0.0, port 5678
```

**Keep this terminal open!**

#### 3. Start Node.js Server (Terminal 2)

Open a **new terminal** and run:
```bash
cd aiAgent_updated/aiAgent_updated
node server.js
```

Or using npm:
```bash
npm start
```

You should see:
```
✅ Configuration loaded from config.json
✅ Email transporter configured
🔄 Attempting to connect to SQL Server...
✅ Connected to SQL Server successfully!
🚀 Server running on http://localhost:3000
📊 Database: YOUR_SERVER/EOC
```

**Keep this terminal open!**

### Access the Application

1. **Main Application:**
   - Open your browser and go to: `http://localhost:3000`
   - Or open `index.html` directly
   - **Note:** Chat functionality requires n8n to be running

2. **Admin Dashboard:**
   - Go to: `http://localhost:3000/admin.html`
   - Login with:
     - Username: `admin`
     - Password: `123456`

### Stop All Services

- **Stop Node.js Server:** Press `Ctrl + C` in Terminal 2
- **Stop n8n:** Press `Ctrl + C` in Terminal 1
- **SQL Server:** Stop via Services or leave running

### Port Already in Use Error

If you get `EADDRINUSE: address already in use :::3000`:

**Windows PowerShell:**
```powershell
# Stop all Node.js processes
Get-Process -Name node -ErrorAction SilentlyContinue | Stop-Process -Force

# Then start the server again
node server.js
```

**Or find and kill the specific process:**
```powershell
# Find what's using port 3000
Get-NetTCPConnection -LocalPort 3000

# Kill the process (replace PID with the actual process ID)
Stop-Process -Id <PID> -Force
```

### Quick Start Script (Optional)

You can create a batch file to start all services:

**start-all.bat** (Windows):
```batch
@echo off
echo Starting n8n...
start "n8n" cmd /k n8n start
timeout /t 3
echo Starting Node.js server...
cd aiAgent_updated\aiAgent_updated
start "Node Server" cmd /k node server.js
echo All services starting...
pause
```

## 🔐 Admin Access

### Hardcoded Admin Credentials

- **Username:** `admin`
- **Password:** `123456`

### Database Admin Access

Users with the role **"EOC Director"** can also access the admin dashboard using their email and password.

## 📡 API Endpoints

### User Management
- `POST /api/signup` - Create new user account
- `POST /api/login` - User login
- `GET /api/users` - Get all users (admin only)
- `DELETE /api/users/:email` - Delete user (admin only)

### Password Recovery
- `POST /api/password-recovery` - Submit password recovery request
- `GET /api/password-recovery/requests` - Get pending requests (admin only)
- `POST /api/approve-password-recovery` - Approve recovery request (admin only)
- `GET /api/validate-reset-token/:token` - Validate reset token
- `POST /api/reset-password-with-token` - Reset password with token

### System
- `GET /api/health` - Check server and database status

## 🛠️ Troubleshooting

### Database Connection Issues

**Error: `ETIMEOUT` or connection timeout**

1. **Check SQL Server is running:**
   - Open Services (services.msc)
   - Find "SQL Server (SQLEXPRESS)" or your instance
   - Make sure it's running

2. **Enable TCP/IP:**
   - Open SQL Server Configuration Manager
   - Go to SQL Server Network Configuration → Protocols
   - Enable TCP/IP
   - Restart SQL Server service

3. **Start SQL Server Browser:**
   - In Services, find "SQL Server Browser"
   - Start the service
   - Set it to Automatic

4. **Check Firewall:**
   - Allow SQL Server through Windows Firewall
   - Default port: 1433

**Error: `Login failed for user`**

1. **For Windows Authentication:**
   - Make sure your Windows user has SQL Server access
   - Run `grant-database-access.sql` in SSMS

2. **For SQL Server Authentication:**
   - Enable Mixed Mode Authentication in SQL Server
   - Run `enable-sql-auth.sql` in SSMS
   - Create login: `create-sql-login.sql`

### n8n Issues

**Error: `Failed to fetch` or `N8N Disconnected`**

1. **Check n8n is running:**
   - Open: `http://localhost:5678`
   - If it doesn't load, n8n is not running
   - Start n8n: `n8n start`

2. **Check webhook URL:**
   - Verify the webhook path in n8n matches the URL in `index.js`
   - Default: `http://localhost:5678/webhook/806f0f29-a798-465d-965a-8c25aa3762af/chat`

3. **Check workflow is active:**
   - In n8n, go to your workflow
   - Make sure it's **activated** (toggle switch in top right)
   - Inactive workflows won't respond to webhooks

4. **Test webhook:**
   - Open browser console (F12)
   - Run: `testWebhookConnection()`
   - Check the error message for details

5. **Check CORS:**
   - n8n should allow CORS by default
   - If issues persist, check n8n settings

**Chat not working:**

- Make sure n8n is running on port 5678
- Verify the workflow is active
- Check browser console for errors
- Test webhook connection using `testWebhookConnection()`

### Email Issues

**Emails not sending:**

1. **Check Gmail App Password:**
   - Go to Google Account → Security
   - Enable 2-Step Verification
   - Generate App Password
   - Use the App Password in `config.json`

2. **Check SMTP settings:**
   - Verify `SmtpHost`: `smtp.gmail.com`
   - Verify `SmtpPort`: `587`
   - Check `SmtpUser` and `SmtpPassword` are correct

### Server Not Starting

**Error: `Cannot find module`**

- Run `npm install` to install dependencies

**Error: `Port 3000 already in use`**

- Stop other applications using port 3000
- Or change the port in `server.js`: `const PORT = process.env.PORT || 3000;`

## 📁 Project Structure

```
aiAgent_updated/
├── server.js                 # Node.js backend server
├── config.json              # Configuration file
├── package.json             # Node.js dependencies
├── index.html              # Main application page
├── index.js                # Main application JavaScript
├── index.css               # Main application styles
├── admin.html              # Admin dashboard page
├── admin.js                # Admin dashboard JavaScript
├── admin.css               # Admin dashboard styles
├── reset-password.html     # Password reset page
├── database_EOC.sql        # Database setup script
├── add-reset-token.sql     # Add reset token columns
├── My workflow 4.json     # n8n workflow file (optional)
└── README.md               # This file
```

## 🔄 Development

### Using Nodemon (Auto-restart on changes)

1. **Install nodemon globally:**
   ```bash
   npm install -g nodemon
   ```

2. **Run with nodemon:**
   ```bash
   npm run dev
   ```

   Or:
   ```bash
   nodemon server.js
   ```

## 📝 Notes

- **Node.js Server** runs on port **3000** by default
- **n8n** runs on port **5678** by default
- Database name: **EOC**
- Admin dashboard requires authentication
- Password recovery emails expire after 24 hours
- All passwords are hashed using bcrypt
- **Chat functionality requires n8n to be running**
- n8n workflow must be **activated** to receive webhook requests

## 🆘 Support

If you encounter any issues:

1. Check the terminal/console for error messages
2. Verify all prerequisites are installed
3. Check database connection settings
4. Verify email configuration
5. Review the troubleshooting section above

## 📄 License

This project is for internal use by Innomergence Solutions.

---

**Made with ❤️ for Emergency Operations Center**

