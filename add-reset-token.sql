-- =========================
-- Add Reset Token Column to PasswordRecovery Table
-- =========================
-- Run this script in SQL Server Management Studio (SSMS)

USE EOC;
GO

-- Add reset_token column if it doesn't exist
IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('PasswordRecovery') AND name = 'reset_token')
BEGIN
    ALTER TABLE PasswordRecovery
    ADD reset_token NVARCHAR(255) NULL,
        token_expires_at DATETIME2 NULL;
    
    PRINT '✅ Added reset_token and token_expires_at columns to PasswordRecovery table';
END
ELSE
BEGIN
    PRINT 'reset_token column already exists';
END
GO

-- Add index on reset_token for faster lookups
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_PasswordRecovery_ResetToken')
BEGIN
    CREATE INDEX IX_PasswordRecovery_ResetToken ON PasswordRecovery(reset_token);
    PRINT '✅ Created index on reset_token';
END
ELSE
BEGIN
    PRINT 'Index on reset_token already exists';
END
GO

PRINT 'Database update completed!';
GO

