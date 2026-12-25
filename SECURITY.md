# Security Policy

PearOffice is local-first software that processes documents on your own computer.

## Reporting a Vulnerability

Please report security issues privately by opening a security advisory on GitHub (<https://github.com/axay-zip/PearOffice/security/advisories>) rather than posting exploit details in a public issue.

## Security Model

- The local HTTP host listens strictly on `127.0.0.1` (random free port in the desktop app) and enforces `Host` and `Origin` checks.
- Strict Content Security Policy (`connect-src 'self'`) prevents the editor page and engine from making external network requests.
- Image uploads (`POST /upload/:id`) validate file content magic bytes, cap size at 10 MB, and store files under random UUID names inside the document's temp folder.
- The desktop shell shuts down its loopback host cleanly via a one-time token (`POST /__shutdown`), removing temporary document folders on exit.
