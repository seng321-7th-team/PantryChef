// Runs before every test file (Jest `setupFiles`). ConfigModule.forRoot() validates the
// environment when app.module is imported, so tests need a syntactically valid URL.
// No test opens a connection with it; the HTTP tests replace the database driver.
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/pantrychef_test';
