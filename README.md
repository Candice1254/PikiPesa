# PikiPesa — Instaward Sprint Deliverable

Dollar savings and portable, rider-owned credit for Kenya's boda boda riders — built on **M-Pesa Daraja (C2B + STK Push)** and **Stellar USD settlement rails**, with a **Bare React Native (TypeScript)** mobile app and **SMS/USSD (`*384*745#`)** fallback.

---

## SOW Deliverables Mapping

| Deliverable | Implemented Components |
| --- | --- |
| **Deliverable 1:** M-Pesa Daraja (C2B + STK Push) + KYC-lite onboarding + Non-custodial Stellar USD rails | `apps/api/src/services/daraja.service.ts`, `apps/api/src/routes/daraja.routes.ts`, `apps/api/src/routes/riders.routes.ts`, `apps/api/src/services/stellar.service.ts`, `apps/mobile/src/crypto/stellarVault.ts`, `apps/mobile/src/screens/OnboardingScreen.tsx` |
| **Deliverable 2:** Configurable Auto-Sweep Engine (% of fares → USD vault) + Rider Dashboard + SMS/USSD fallback | `apps/api/src/services/autosweep.service.ts`, `apps/api/src/services/reconciliation.service.ts`, `apps/api/src/services/messaging.service.ts`, `apps/api/src/routes/ussd.routes.ts`, `apps/mobile/src/screens/DashboardScreen.tsx`, `VaultRuleScreen.tsx`, `CollectFareScreen.tsx`, `CreditScreen.tsx`, `ProfileScreen.tsx` |
| **Deliverable 3:** Live Pilot Stage Tracking + Anonymized Ambassador Evidence Export | `apps/api/src/routes/stages.routes.ts` (`GET /api/pilot/evidence`), Stage onboarding model in `apps/api/prisma/schema.prisma`, Pilot & Ambassador Tools sheet inside `ProfileScreen.tsx` |

---

## Architecture

```
Pikipesa/
├── packages/shared/       # Shared TypeScript types, Kenyan phone normalizer, sweep math
├── apps/api/              # Fastify + TypeScript + Prisma (SQLite dev / PostgreSQL prod)
│   ├── prisma/schema.prisma
│   └── src/
│       ├── services/      # daraja, stellar (Horizon + Testnet Anchor), autosweep, credit, messaging, reconciliation
│       └── routes/        # riders, daraja (C2B + STK), ussd, pilot/evidence
└── apps/mobile/           # Bare React Native 0.88 + TypeScript (Android & iOS)
    └── src/
        ├── crypto/        # On-device Ed25519 keypair + Stellar V1 XDR signing (secret never leaves phone)
        ├── api/           # Typed REST client with configurable server URL
        └── screens/       # Onboarding (KYC-lite), Dashboard, Collect Fare, Auto-Save Vault, Credit & USSD
```

### How Non-Custodial Stellar USD Settlement Works
1. During KYC-lite onboarding, the mobile app generates a real **Stellar Ed25519 keypair** (`G...` public key, `S...` secret key) on-device. Only the `G...` public key is sent to the backend.
2. In `STELLAR_MODE=testnet`, the backend auto-bootstraps a persistent PikiPesa Testnet Anchor (`USD` Issuer + Distribution Treasury funded via Friendbot) and funds the rider's vault account via Friendbot.
3. The mobile app fetches an unsigned `changeTrust` XDR, signs it **locally on-device** with the rider's secret key, and submits it to Stellar Horizon.
4. On every confirmed M-Pesa C2B or STK Push fare (deduplicated idempotently by `MpesaReceiptNumber`):
   - The auto-sweep engine converts the configured `%` from KES to USD.
   - It submits a **real Stellar transaction** with memo `PKP:<MpesaReceiptNumber>` — either a direct `Payment` (when trustline is active) or a non-custodial `ClaimableBalance` (for USSD/feature-phone riders).
   - It sends an everyday-language SMS confirmation (zero crypto jargon).

---

## Quick Start

### 1. Start the Backend API
```bash
# From repository root
npm install
npm run build:shared
cp apps/api/.env.example apps/api/.env
npm run db:push
npm run db:seed       # Optional: creates demo rider Brian Ochieng (0712345678)
npm run dev:api       # Runs on http://localhost:4000
```

### 2. Run Backend & Live Stellar Testnet Tests
```bash
# Fast offline integration test (Onboarding -> C2B -> Idempotency -> STK -> Auto-Sweep -> USSD -> Evidence)
npm run test:api

# LIVE Stellar Testnet verification (real Friendbot funding, local trustline signing, on-chain USD payment & reconciliation)
npm --workspace=@pikipesa/api run test:testnet
```

### 3. Run the Bare React Native Mobile App
```bash
cd apps/mobile

# Start Metro bundler
npm start

# Android (with emulator or USB device running)
npm run android

# iOS (first time: install CocoaPods)
cd ios && pod install && cd ..
npm run ios
```

> **Networking Tip:** The app defaults to `http://10.0.2.2:4000` on Android Emulator and `http://localhost:4000` on iOS Simulator. On a physical phone over Wi-Fi, tap **API Server** at the bottom of the Onboarding screen and set `http://<your-computer-lan-ip>:4000`.

---

## Switching from Sandbox Simulator to Live Production Keys

Edit `apps/api/.env`:

- **Safaricom Daraja (Sandbox or Live):**
  Set `DARAJA_MODE=daraja_sandbox` (or `daraja_production`), add `DARAJA_CONSUMER_KEY`, `DARAJA_CONSUMER_SECRET`, `DARAJA_SHORTCODE`, `DARAJA_PASSKEY`, `DARAJA_C2B_SHORTCODE`, and your public HTTPS `DARAJA_CALLBACK_BASE_URL`, then call `POST /api/daraja/c2b/register`.
- **Stellar Mainnet USDC:**
  Set `STELLAR_MODE=mainnet`, `STELLAR_HORIZON_URL=https://horizon.stellar.org`, `STELLAR_USD_ASSET_CODE=USDC`, `STELLAR_USD_ASSET_ISSUER=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`, and your funded `STELLAR_TREASURY_SECRET`.
- **Africa's Talking SMS & USSD:**
  Set `AT_MODE=live`, `AT_USERNAME`, `AT_API_KEY`, and point your Africa's Talking USSD callback URL to `POST https://<your-domain>/api/ussd/callback`.

---

## Ambassador Review Evidence Endpoints
- `GET /health` — Confirms live service status, Daraja mode, Stellar network, and FX rate.
- `GET /api/pilot/evidence` — Returns anonymized pilot ledger mapping M-Pesa receipt IDs to Stellar USD transaction hashes and clickable Stellar Expert explorer URLs.
- `POST /api/riders/:id/reconcile` — Verifies ledger balance against live Stellar Horizon on-chain balance and retries any failed sweeps.
