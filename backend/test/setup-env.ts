// Runs before every test file (Jest `setupFiles`). ConfigModule.forRoot() validates the
// environment when app.module is imported, so tests need a syntactically valid URL.
// No test opens a connection with it; the HTTP tests replace the database driver.
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/pantrychef_test';

// Test-only signing key (at least 32 bytes). Never use it outside the unit tests.
process.env.JWT_SECRET ??= 'test-only-jwt-secret-not-for-any-real-deployment';
