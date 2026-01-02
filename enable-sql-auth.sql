-- =========================
-- Enable SQL Server Authentication Mode
-- =========================
-- Run this script in SSMS
-- This enables both Windows and SQL Server Authentication

-- Check current authentication mode
EXEC xp_loginconfig 'login mode';
GO

-- Enable SQL Server and Windows Authentication mode
EXEC xp_instance_regwrite 
    N'HKEY_LOCAL_MACHINE', 
    N'Software\Microsoft\MSSQLServer\MSSQLServer', 
    N'LoginMode', 
    REG_DWORD, 
    2; -- 2 = Mixed Mode (Windows + SQL Server Authentication)
GO

PRINT '✅ SQL Server Authentication mode enabled!';
PRINT '';
PRINT '⚠️  IMPORTANT: You must RESTART SQL Server service for this to take effect!';
PRINT '';
PRINT 'To restart:';
PRINT '1. Open Services (services.msc)';
PRINT '2. Find "SQL Server (SQLEXPRESS)"';
PRINT '3. Right-click → Restart';
PRINT '';
PRINT 'After restarting, the connection should work!';
GO

