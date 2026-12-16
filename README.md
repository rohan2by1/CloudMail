# CloudMail — Free Gmail Web Client on Cloudflare Workers

A fast, zero-cost webmail application to read, search, compose, reply to, and manage your Google (Gmail) emails, running on **Cloudflare Workers (Free plan)** + **Google Gmail API (Free)**.

- **Zero database cost:** OAuth tokens are stored in an AES-256-GCM encrypted `HttpOnly` cookie using Web Crypto API (`crypto.subtle`).
- **Free hosting:** Cloudflare Workers Free tier gives 100,000 requests/day and unlimited static asset requests with no credit card required.
- **Free Gmail API:** Google Cloud's Gmail API is free (no billing account needed).

---

## 1. Create Free Google OAuth Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a new project (e.g. `CloudMail`).
2. In **APIs & Services → Library**, search for **Gmail API** and click **Enable**.
3. In **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal if using Google Workspace) and click **Create**.
   - Fill in App name (`CloudMail`) and your email.
   - Under **Scopes**, add:
     - `https://www.googleapis.com/auth/gmail.readonly`
     - `https://www.googleapis.com/auth/gmail.send`
     - `https://www.googleapis.com/auth/gmail.modify`
     - `https://www.googleapis.com/auth/userinfo.email`
     - `https://www.googleapis.com/auth/userinfo.profile`
   - Under **Test users**, add your own Gmail address (keeps the app in free Testing mode without needing Google verification).
4. In **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs:
     - Local dev: `http://localhost:5173/api/auth/callback`
     - Production: `https://<your-worker-name>.<your-subdomain>.workers.dev/api/auth/callback`
   - Copy the **Client ID** and **Client Secret**.

---

## 2. Run Locally

```bash
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and a random 64-char `SESSION_SECRET` (e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).

Then start the dev server:

```bash
npm install
npm run dev
```

Open `http://localhost:5173` and click **Sign in with Google**.

---

## 3. Deploy Free to Cloudflare Workers

1. Log in to Cloudflare (free account):
   ```bash
   npx wrangler login
   ```
2. Set your production secrets:
   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put SESSION_SECRET
   ```
3. Build and deploy:
   ```bash
   npm run deploy
   ```
4. Add your deployed `https://<your-worker>.workers.dev/api/auth/callback` URL to Google Cloud Console's **Authorized redirect URIs**.
