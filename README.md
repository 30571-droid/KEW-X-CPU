# KEW X CPU — Computer Hardware & IT Store

> **"มากกว่าคอม คือโอกาสสู่อนาคต"** (More than a computer, it's an opportunity for the future)  
> Founder & CEO: **นายกรวิชญ์ บูรณ์เจริญ** (Kew) — Educational Full-Stack E-Commerce Project

---

## Key Features

- **Customer Storefront**: Hero campaign with CEO portrait & slogan, 4-pillar service highlights (Free shipping > ฿2,500, 24/7 support, on-site assembly & delivery, monthly yellow-tag flash sales), 10 hardware & service categories, and 5 target audience recommendations.
- **Catalog & Multi-Faceted Filtering**: Filter by category, price range, brand, flash sale tag, target audience, and keyword search. Includes a full Product Detail modal with technical specs, live stock status, and warranty info.
- **Shopping Cart & Checkout**: Slide-over cart drawer with live subtotal, automatic free shipping threshold (`>= ฿2,500`), PromptPay QR generator, Credit/Debit Card form, Bank Transfer details, and **Payment Slip Upload with preview** before confirmation.
- **Interactive PC Builder**: Step-by-step custom rig configurator (CPU, Motherboard, RAM, GPU, Storage, PSU, Case) with real-time socket/RAM/form-factor compatibility checks, wattage estimator, quick-load presets, and one-click Add Full Build to Cart.
- **Admin Dashboard**: Full Product Management (Add, Edit, Delete, Stock & Pricing updates) and Order Management (Customer details, Payment Slip inspection modal, and live Status transitions: Pending → Paid → Assembling → Shipped → Completed).
- **Relational SQLite + Firebase Firestore**: Backend powered by normalized SQLite tables (`categories`, `products`, `orders`, `order_items`, `staff_accounts`) with isolated payment slip file storage, paired with optional Firebase Firestore cloud sync.

---

## Directory Structure

```text
kew-x-cpu/
├── .github/workflows/deploy.yml  # Auto-builds & deploys dist/ to GitHub Pages (prevents blank screen)
├── database/
│   └── kewxcpu.sql               # Standard SQL schema + seed data (MySQL / phpMyAdmin / SQLite)
├── prisma/
│   └── schema.prisma             # Relational schema (Category, Product, Order, OrderItem)
├── data/
│   ├── kewxcpu.sqlite            # Relational SQLite database (auto-seeded on startup)
│   └── slips/                    # Uploaded payment slip images stored outside DB rows
├── scripts/
│   └── export-sql.ts             # Exports SQLite tables into database/kewxcpu.sql
├── server/
│   ├── auth.ts                   # Salted scrypt password hashing & HMAC staff tokens
│   └── database.ts               # node:sqlite relational database layer & transactions
├── public/
│   └── assets/aistudio/          # Brand & CEO visual assets
├── src/
│   ├── components/
│   │   ├── AdminTable.tsx        # Admin Products CRUD & Order Status/Slip Management
│   │   ├── CartDrawer.tsx        # Slide-over shopping bag & free shipping calculator
│   │   ├── CatalogView.tsx       # Searchable & filterable hardware catalog
│   │   ├── CheckoutModal.tsx     # Multi-channel payment + slip upload & preview
│   │   ├── Navbar.tsx            # Top navigation bar & mobile drawer
│   │   ├── OrdersView.tsx        # Customer order tracking & receipts
│   │   ├── PCBuilder.tsx         # Interactive compatibility-checked PC customizer
│   │   ├── ProductCard.tsx       # Uniform product grid card
│   │   ├── ProductDetailView.tsx # Full product detail & technical specifications page
│   │   ├── ProductImage.tsx      # Hardware photo + custom technical SVG fallbacks
│   │   └── StorefrontHome.tsx    # Homepage Hero, CEO spotlight, categories & audiences
│   ├── context/
│   │   └── StoreContext.tsx      # React Context API for Cart, PC Builder, Products & Orders
│   ├── data/
│   │   └── seed.ts               # Seed catalog & sample orders
│   ├── types/
│   │   └── store.ts              # Shared TypeScript interfaces
│   ├── utils/
│   │   ├── assets.ts             # GitHub Pages subpath-safe asset URL resolver
│   │   ├── commerce.ts           # Pure cart totals, shipping & formatting helpers
│   │   ├── commerce.test.ts      # Unit tests via node:test
│   │   └── pcBuilder.ts          # Compatibility & wattage rules
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── server.ts                     # Express REST API + Vite middleware
├── package.json
└── tsconfig.json
```

---

## SQL Database File (`.sql`) & Local Setup

### 1. Using the `.sql` File (`database/kewxcpu.sql`)
A complete SQL script with `CREATE TABLE` statements and `INSERT INTO` rows for all 13 categories, 79 products, and sample orders is included at `database/kewxcpu.sql` (compatible with MySQL/phpMyAdmin in XAMPP and SQLite). To regenerate it after editing products in SQLite:
```bash
npm run db:sql
```

### 2. Install Dependencies & Run Locally (Express + SQLite on Port 3000)
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### 3. Run Unit Tests & Type Check
```bash
npx tsx --test src/utils/commerce.test.ts server/auth.test.ts server/database.test.ts firestore.rules.test.ts
npm run lint
```

### 4. Build for Production
```bash
npm run build
NODE_ENV=production npm start
```

---

## Hosting on GitHub Pages (No Blank Screen)

Because this project is written in React + TypeScript (`src/main.tsx`), opening the raw `index.html` directly on GitHub Pages without building produces a blank page. This repository includes `.github/workflows/deploy.yml` and relative asset paths (`base: './'`):

1. Push the code to your `main` branch on GitHub.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. GitHub will automatically run `npm run build` and publish the compiled `dist/` site.

---

## Pushing to GitHub

```bash
git init
git add .
git commit -m "Initial commit: KEW X CPU full-stack e-commerce platform"
git branch -M main
git remote add origin https://github.com/<your-username>/kew-x-cpu.git
git push -u origin main
```
