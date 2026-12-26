# Qr MenuPanels

Interactive **catalog/book-style QR menu** and **restaurant admin dashboard**. Features realistic page-flip animations (StPageFlip), paper sound effects, ambient background music, and video category covers. Diners browse and place orders while admins manage inventory and live orders.

## Features
- **Public menu** (`/menu`) — media/video on the left, menu items on the right; tapping an item expands details.
- Realistic **book page flip** + Pixabay paper sound effects + Web Audio ambient music.
- **Cart & order** placement.
- **Admin dashboard** (`/dashboard`): overview, menu management (category/product CRUD + inventory), tables & QR codes, live orders, and settings.
- **Table-specific QR** (`/masa/[id]`) — automatically tags each order with its table.

## Development
```bash
npm install
npm run dev      # http://localhost:3100 (webpack)
```

## Tech Stack
Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, framer-motion, react-pageflip, qrcode.react.

## Data Storage
Currently backed by local JSON files: `data/menu.json` and `data/orders.json`.

> ⚠️ **Vercel / serverless note:** Vercel's filesystem is **read-only**. Viewing the menu works out of the box, but **creating orders and admin edits** (operations that write to disk) will not persist or may fail on Vercel. For production persistence, migrate storage to a database (e.g., Supabase, Vercel Postgres/KV).

## Notes
- Locally, `distDir` is set to `.next.nosync` to avoid iCloud sync conflicts; on Vercel it automatically falls back to `.next`.
