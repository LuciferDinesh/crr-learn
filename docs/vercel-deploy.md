# Deploying CRR Learn to Vercel

## 1. Link Project & Provision Vercel Marketplace Storage

From `crr-learn/`:

```bash
npx vercel link
npx vercel integration add neon        # or `prisma` (Managed Postgres with PITR backups)
npx vercel integration add upstash     # Serverless Redis for rate limiting & session revocation
npx vercel blob create-store crr-learn-assets --access private
```

This injects `DATABASE_URL`, `DATABASE_URL_POOLED`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `BLOB_READ_WRITE_TOKEN`.

## 2. Configure Required Application Secrets

No external Mux or Cloudflare account is required — **CRR Native Stream** is built in and uses Vercel Blob (`BLOB_READ_WRITE_TOKEN`) automatically:

```bash
npx vercel env add AUTH_SECRET production
npx vercel env add VIDEO_SIGNING_PRIVATE_KEY production
```

## 3. Apply Database Migrations (`0001_init` .. `0003_full_persistence`) & Seed

```bash
npx vercel env pull .env.local --yes
npx prisma migrate deploy
SEED_ADMIN_EMAIL="admin@crrengg.ac.in" SEED_ADMIN_PASSWORD="your-strong-password" NODE_ENV=production npx tsx prisma/seed.ts
```

## 4. Deploy & Verify Production Health

```bash
npx vercel deploy --prod
curl https://<your-domain>.vercel.app/api/v1/health
```

Confirm `"databaseConfigured": true`, `"databaseConnected": true`, `"blobConfigured": true`, `"videoProvider": "crr-native"`, and `"deploymentRegion": "bom1"`.

## 5. Run Staged Load Test Against Staging URL

```bash
k6 run -e BASE_URL=https://<your-staging-url>.vercel.app k6/load-test.js
```
