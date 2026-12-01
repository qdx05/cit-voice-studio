# Remote web Admin authentication

Remote browser access to the CIT Voice Studio interface is protected by one Admin account. There is no public registration or user management.

## Coolify environment variables

Set these on the application service before deploying:

| Variable | Description |
|---|---|
| `CIT_ADMIN_USERNAME` | Admin login name |
| `CIT_ADMIN_PASSWORD` | Strong, unique Admin password |
| `CIT_AUTH_SECRET` | Random secret of at least 32 characters |
| `CIT_COOKIE_SECURE` | Optional; defaults to `true`. Set to `false` only for plain-HTTP local testing |

Generate a secret on a trusted machine, for example:

```bash
openssl rand -hex 32
```

Do not commit credentials, put them in frontend build variables, or send them in chat. Enter them directly in Coolify's environment variable settings and redeploy/restart the service.

## Behavior

- The sign-in page is served at the app root (`/`); the session status endpoint is internal and does not expose credentials.

- The web login is available only while the existing **Remote Access** feature is enabled.
- The browser session is stored in an HttpOnly, SameSite=Strict cookie and expires after 12 hours. Logging out revokes that session.
- Session identifiers are stored hashed in `~/CitVoiceStudio/admin-sessions.json`; keep the existing persistent application data volume mounted.
- The Admin session authorizes the web UI and its internal management APIs. The existing TTS API key remains separate and continues to work for external API clients.
- The remote-access settings endpoint is never exposed remotely because it returns the TTS API key.
- Local desktop access continues without an Admin login.
- If the environment variables are missing or the auth secret is shorter than 32 characters, remote Admin login fails closed.

## Deployment checklist

1. Keep the existing Coolify volume mounts unchanged so history, settings, models and custom voices remain available.
2. Add the three required variables in Coolify.
3. Confirm Remote Access is enabled in the app configuration and the server is listening on the container interface.
4. Deploy the branch/image and open the domain over HTTPS.
5. Log in using the Admin credentials configured in Coolify.
