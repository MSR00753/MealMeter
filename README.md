# MealMeter

**Live website** · [Open MealMeter](https://meal-meter-five.vercel.app/)

MealMeter tracks meals, deposits, and shared expenses for a mess. Sign in to create or join a workspace and view its records. Workspaces use MongoDB.

## Run locally

1. Install Node.js 22 or later and run `npm ci`.
2. Copy `.env.example` to `.env.local`. Set `MONGODB_URI` to your MongoDB connection string and choose a long random `SESSION_SECRET`. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Run `npm run dev` and open http://localhost:3000.
4. Create an account and a mess. Add a member using their email. Give them their invitation code privately. They can sign up with that email and use the code to join.

### Windows local preview with MongoDB

Extract the [MongoDB Community Server ZIP](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-windows-zip/) under `.local-mongo` and create a `.local-mongo/data` directory. Start `mongod.exe` from its `bin` directory with `--bind_ip 127.0.0.1 --port 27028 --dbpath <absolute path to .local-mongo/data>`. In `.env.local`, use `MONGODB_URI=mongodb://127.0.0.1:27028` and `MONGODB_DB=mealmeter`.

With MongoDB running, start `npm.cmd run dev -- --hostname 127.0.0.1 --port 3174` and open http://127.0.0.1:3174. The local data directory retains your records across restarts. Keep `.env.local` and `.local-mongo` private. When hosting online, use a MongoDB instance reachable by your host and a separate production session secret.

## Deploy

Use a Node.js host with Next.js support. Import the repository, set the same environment variables in the host, and allow that host to reach your MongoDB instance. For a self-managed Node.js host, run `npm ci`, `npm run build`, and `npm start` behind HTTPS. Production login cookies require HTTPS. Keep MongoDB credentials and the session secret in the host's environment settings.

## Install and enable device notifications

- Open MealMeter over HTTPS in your phone's browser. On Android Chrome, select **Install app** when offered, or use **⋮ → Add to Home screen → Install**. On iPhone or iPad, open Safari and use **Share → Add to Home Screen**. Select **Open as Web App** if shown.
- Sign in inside the app. Open **Notifications → Enable device notifications** and grant permission. Repeat on each device you want to receive alerts on.
- Use **Send test notification** on the same screen to check that a system alert reaches that device.
- Alerts follow the same member targeting as the Notifications feed, including changes a manager records for their own account. The system alert opens the feed, where the member can see the details after signing in. MealMeter needs an internet connection to sync and save records.
- Web Push signing keys and subscriptions are stored in MongoDB. Retain the `pushConfig` and `pushDevices` collections when restoring or migrating a production database.

## Accounting

Meals and money are stored as integers in hundredths. Market expenses determine the meal rate. Meal charges allocate rounding differences so member charges always add up to the market total. Shared expenses split across selected members, and shopper credits split across the selected shoppers. Both allocate leftover cents so the original amount is preserved. A member's balance is their opening balance plus deposits minus expenses. Closing a period locks its entries, with an option to carry the closing balances forward.

Meal requests use Asia/Dhaka time. A daily auto request remains in effect until the member replaces it.

`npm test` verifies the accounting rules. `npm run typecheck` and `npm run build` check the application.

## Repository structure

| Path | Purpose |
| --- | --- |
| `app/page.tsx` and `app/layout.tsx` | Next.js homepage and root layout |
| `app/components/dashboard.tsx` | Dashboard and interactive workspace UI |
| `app/styles/global.css` | Global and responsive styles |
| `app/api/account/` | Account and sign-in API |
| `app/api/mess/` | Household, period, and entry API |
| `lib/accounting/model.ts` | Shared types, date handling, and balance calculations |
| `lib/server/auth-and-db.ts` | Server-side authentication, sessions, and MongoDB access |
| `public/` | Logo and photos |
| `tests/` | Accounting tests |

Follow the homepage into the dashboard for UI changes. Start in the accounting model for changes to calculations and in the API routes for changes to saved workflows.
