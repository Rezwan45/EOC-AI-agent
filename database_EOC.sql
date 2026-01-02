-- =========================
-- SQL Server Database Setup for EOC Database
-- =========================
-- Run this script in SQL Server Management Studio (SSMS)
-- Make sure you're connected to: DESKTOP-JNNGMGP\SQLEXPRESS

-- Create database (if it doesn't exist)
IF NOT EXISTS (SELECT * FROM sys.databases WHERE name = 'EOC')
BEGIN
    CREATE DATABASE EOC;
    PRINT 'Database EOC created successfully!';
END
ELSE
BEGIN
    PRINT 'Database EOC already exists.';
END
GO

USE EOC;
GO

-- Grant permissions to the current user (Windows Authentication)
DECLARE @CurrentUser NVARCHAR(255) = SUSER_SNAME();
DECLARE @SQL NVARCHAR(MAX);

-- Add user to database if not exists
IF NOT EXISTS (SELECT * FROM sys.database_principals WHERE name = @CurrentUser)
BEGIN
    SET @SQL = 'CREATE USER [' + @CurrentUser + '] FOR LOGIN [' + @CurrentUser + ']';
    EXEC sp_executesql @SQL;
    PRINT 'User ' + @CurrentUser + ' created in database.';
END

-- Grant db_owner role to the user
SET @SQL = 'ALTER ROLE db_owner ADD MEMBER [' + @CurrentUser + ']';
BEGIN TRY
    EXEC sp_executesql @SQL;
    PRINT 'Granted db_owner permissions to ' + @CurrentUser;
END TRY
BEGIN CATCH
    PRINT 'Note: User may already have permissions.';
END CATCH
GO

-- Create Users table
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'Users')
BEGIN
    CREATE TABLE Users (
        id INT IDENTITY(1,1) PRIMARY KEY,
        email NVARCHAR(255) NOT NULL UNIQUE,
        password NVARCHAR(255) NULL, -- NULL for Google auth users
        role NVARCHAR(100) NOT NULL,
        name NVARCHAR(255) NULL,
        picture NVARCHAR(500) NULL, -- For Google profile picture
        auth_method NVARCHAR(50) DEFAULT 'email', -- 'email' or 'google'
        signup_date DATETIME2 DEFAULT GETDATE(),
        last_active DATETIME2 NULL,
        status NVARCHAR(50) DEFAULT 'active',
        created_at DATETIME2 DEFAULT GETDATE(),
        updated_at DATETIME2 DEFAULT GETDATE()
    );

    -- Create index on email for faster lookups
    CREATE INDEX IX_Users_Email ON Users(email);
    
    PRINT 'Users table created successfully!';
END
ELSE
BEGIN
    PRINT 'Users table already exists.';
END
GO

-- Create PasswordRecovery table (optional - for password recovery requests)
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'PasswordRecovery')
BEGIN
    CREATE TABLE PasswordRecovery (
        id INT IDENTITY(1,1) PRIMARY KEY,
        email NVARCHAR(255) NOT NULL,
        role NVARCHAR(100) NOT NULL,
        requested_at DATETIME2 DEFAULT GETDATE(),
        status NVARCHAR(50) DEFAULT 'pending', -- 'pending', 'completed', 'cancelled'
        FOREIGN KEY (email) REFERENCES Users(email)
    );
    
    PRINT 'PasswordRecovery table created successfully!';
END
ELSE
BEGIN
    PRINT 'PasswordRecovery table already exists.';
END
GO

PRINT 'Database setup completed!';
GO

