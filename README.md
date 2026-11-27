# MealMeter

MealMeter tracks meals, deposits, and shared expenses for a mess. The landing dashboard shows sample records until you sign in. Real workspaces use MongoDB.

## Run locally

1. Install Node.js 22 or later and run `npm ci`.
2. Copy `.env.example` to `.env.local`. Set `MONGODB_URI` to your MongoDB connection string and choose a long random `SESSION_SECRET`. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Run `npm run dev` and open http://localhost:3000.
4. Create an account and a mess. Add a member using their email. Give them their invitation code privately. They can sign up with that email and use the code to join.

## Deploy

Use a Node.js host with Next.js support. Import the repository, set the same environment variables in the host, and allow that host to reach your MongoDB instance. For a self-managed Node.js host, run `npm ci`, `npm run build`, and `npm start` behind HTTPS. Production login cookies require HTTPS. Keep MongoDB credentials and the session secret in the host's environment settings.

## Accounting

Meals and money are stored as integers in hundredths. Market expenses determine the meal rate. Meal charges allocate rounding differences so member charges always add up to the market total. Shared expenses split across selected members, and shopper credits split across the selected shoppers. Both allocate leftover cents so the original amount is preserved. A member's balance is their opening balance plus deposits minus expenses. Closing a period locks its entries, with an option to carry the closing balances forward.

Meal requests use Asia/Dhaka time. A daily auto request remains in effect until the member replaces it.

`npm test` verifies the accounting rules. `npm run typecheck` and `npm run build` check the application.
