# Security Policy

WrenchBrowse is a college project maintained by one person in their spare time. Security reports
are taken seriously and appreciated.

## Supported versions

| Version | Supported |
| --- | --- |
| 1.7.x | ✅ |
| 1.6.x and older | ❌ — please upgrade first |

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Use GitHub's private vulnerability reporting:
[Security → Report a vulnerability](https://github.com/WrenchBrowser/wrenchbrowse/security/advisories/new)
(repository **Security** tab → **Report a vulnerability**). This creates a private advisory visible
only to you and the maintainer.

If you cannot use GitHub advisories, open a minimal issue asking for a private contact channel
without disclosing any details of the vulnerability.

Please include:

- A description of the issue and its impact
- Steps to reproduce or a proof of concept
- Affected version (shown in the app's Settings panel) and Windows version
- Any suggested fix or mitigation you have in mind

### What to expect

- Acknowledgement within about 7 days
- An assessment and, where possible, a fix and a new release
- Credit in the release notes if you would like it

Please give the project a reasonable opportunity to fix the issue before publicly disclosing it.

## Scope

In scope:

- The WrenchBrowse application (`app/`) — IPC isolation between web content and the privileged
  toolbar, sandbox escapes via preload scripts, vault encryption or master-password handling,
  unsafe URL handling, remote code execution
- The donation page and its preload/IPC channel
- The project website (`site/`) — script injection or privacy violations (external requests)
- The build and release workflow (`.github/workflows/`)

Out of scope:

- Vulnerabilities in Chromium or Electron itself — report those upstream to
  [Electron](https://github.com/electron/electron/blob/main/SECURITY.md); we pick up fixes by
  updating Electron
- Vulnerabilities in third-party dependencies that do not affect how WrenchBrowse uses them
- Physical access to an unlocked PC, or a compromised OS / clipboard manager
- The lack of code signing on the installer (known; documented in the README)
- Social engineering or spam

## Security design notes

- Web pages run in sandboxed, context-isolated `WebContentsView`s with Node integration disabled.
  They never receive privileged APIs; the capture helper exposes only a narrow, validated bridge.
- The password vault is encrypted with AES-256-GCM under a scrypt-derived key (N=32768, r=8, p=1,
  random salt); the master password is never stored. The vault auto-locks after 5 idle minutes and
  copied passwords are cleared from the clipboard after 30 seconds.
- Saved logins are only offered on the same host and port, and never on `http://` when saved for
  `https://`.
- The address bar only loads explicit `http://` and `https://` URLs; other schemes become searches.
- The Support page's IPC handler is restricted to that page's own `WebContents` and only copies
  addresses listed in `app/donations.json`.
- Find-in-page, reset-zoom, tab-switcher and open-project IPC handlers accept requests only from
  the browser's own toolbar `WebContents`. Find and zoom act only on the active tab's page view;
  zoom preferences are validated as plain `http`/`https` origins with bounded factors.
- The website ships a strict Content-Security-Policy and loads no third-party resources.
