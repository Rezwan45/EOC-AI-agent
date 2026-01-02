# SQL Server Integration Setup Guide

This guide will help you set up the SQL Server integration for storing user information.

## Prerequisites

1. **SQL Server** installed and running (you have: `DESKTOP-JNNGMGP\SQLEXPRESS`)
2. **Node.js** installed (version 14 or higher)
3. **SQL Server Management Studio (SSMS)** installed

## Step 1: Create the Database

1. Open **SQL Server Management Studio (SSMS)**
2. Connect to your server: `DESKTOP-JNNGMGP\SQLEXPRESS`
3. Open the file `database.sql` in SSMS
4. Execute the script (Press F5 or click Execute)
5. This will create:
   - Database: `EOC_AI_Users`
   - Table: `Users` (for storing user information)
   - Table: `PasswordRecovery` (for password recovery requests)

## Step 2: Configure SQL Server Authentication

You need to configure the SQL Server connection in `server.js`. 

**Option A: Windows Authentication (Recommended for local development)**
- If you're using Windows Authentication, update `server.js` line 19-20:
```javascript
const sqlConfig = {
    user: '', // Leave empty for Windows Authentication
    password: '', // Leave empty for Windows Authentication
    server: 'DESKTOP-JNNGMGP\\SQLEXPRESS',
    // ... rest of config
    options: {
        encrypt: false,
        trustServerCertificate: true,
        enableArithAbort: true,
        // Add this for Windows Authentication:
        integratedSecurity: true
    }
};
```

**Option B: SQL Server Authentication**
- Update `server.js` line 19-20 with your SQL Server username and password:
```javascript
const sqlConfig = {
    user: 'your_username', // Your SQL Server username
    password: 'your_password', // Your SQL Server password
    server: 'DESKTOP-JNNGMGP\\SQLEXPRESS',
    // ... rest of config
};
```

## Step 3: Install Node.js Dependencies

1. Open a terminal/command prompt in the project folder
2. Run:
```bash
npm install
```

This will install:
- `express` - Web server framework
- `mssql` - SQL Server driver
- `cors` - Cross-Origin Resource Sharing
- `bcrypt` - Password hashing

## Step 4: Start the Backend Server

1. In the terminal, run:
```bash
npm start
```

Or for development with auto-reload:
```bash
npm run dev
```

2. You should see:
```
🚀 Server running on http://localhost:3000
📊 Database: DESKTOP-JNNGMGP\SQLEXPRESS/EOC_AI_Users
✅ Connected to SQL Server successfully!
```

## Step 5: Test the Setup

1. Open your browser and go to: `http://localhost:3000`
2. Try signing up with a new account
3. Check SQL Server to verify the user was created:
   ```sql
   USE EOC_AI_Users;
   SELECT * FROM Users;
   ```

## Troubleshooting

### Connection Error: "Login failed for user"
- **Solution**: Check your SQL Server authentication settings in `server.js`
- Make sure SQL Server Authentication is enabled if using username/password
- Or use Windows Authentication with `integratedSecurity: true`

### Connection Error: "Cannot connect to server"
- **Solution**: 
  - Make sure SQL Server is running
  - Check the server name is correct: `DESKTOP-JNNGMGP\SQLEXPRESS`
  - Verify SQL Server Browser service is running (for named instances)

### Port 3000 already in use
- **Solution**: Change the port in `server.js`:
  ```javascript
  const PORT = process.env.PORT || 3001; // Use different port
  ```
  Then update `CONFIG.apiUrl` in `index.js` to match.

### CORS Errors
- **Solution**: The server already has CORS enabled. If you still see errors, make sure you're accessing the frontend through the same origin or update CORS settings in `server.js`.

## Database Schema

### Users Table
- `id` - Primary key (auto-increment)
- `email` - User email (unique)
- `password` - Hashed password (NULL for Google auth)
- `role` - User role
- `name` - User name (optional)
- `picture` - Profile picture URL (for Google users)
- `auth_method` - 'email' or 'google'
- `signup_date` - Account creation date
- `last_active` - Last login timestamp
- `status` - User status (active, inactive, etc.)

## API Endpoints

- `POST /api/signup` - Create new user
- `POST /api/login` - User login
- `GET /api/users` - Get all users (for admin)
- `DELETE /api/users/:email` - Delete user
- `POST /api/users/activity` - Update user activity
- `POST /api/password-recovery` - Submit password recovery request
- `GET /api/health` - Check server and database status

## Security Notes

- Passwords are hashed using bcrypt before storing
- Never commit passwords or sensitive data to version control
- Consider using environment variables for database credentials in production
- Enable HTTPS in production

