import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  constantTimeEqualText,
  issueStaffToken,
  verifyPassword,
  verifyStaffToken,
  type StaffSessionClaims,
} from './server/auth.ts';
import { StoreDatabase } from './server/database.ts';
import { ORDER_STATUS_SEQUENCE } from './src/utils/commerce.ts';
import type { Order, OrderStatus, Product } from './src/types/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'kewxcpu.sqlite');
const SLIPS_DIR = path.join(DATA_DIR, 'slips');
const LEGACY_JSON_FILE = path.join(DATA_DIR, 'db.json');

const AUTH_SIGNING_SECRET =
  process.env.STAFF_AUTH_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const revokedTokenJtis = new Set<string>();
const failedLoginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS = 15;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;

interface AuthenticatedRequest extends Request {
  staff?: StaffSessionClaims;
}

function extractStaffClaims(req: Request): StaffSessionClaims | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return verifyStaffToken(token, AUTH_SIGNING_SECRET, revokedTokenJtis);
}

function requireStaffAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const claims = extractStaffClaims(req);
  if (!claims) {
    res.status(401).json({ error: 'Staff authentication required.' });
    return;
  }
  req.staff = claims;
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const storeDb = new StoreDatabase({
    dbFile: DB_FILE,
    slipsDir: SLIPS_DIR,
    legacyJsonFile: LEGACY_JSON_FILE,
  });

  // Staff Auth API
  app.post('/api/auth/login', (req, res) => {
    const body = req.body as { email?: unknown; password?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Please provide both staff email and password.' });
      return;
    }

    const throttleKey = `${req.ip || 'local'}:${email}`;
    const now = Date.now();
    const record = failedLoginAttempts.get(throttleKey);
    if (record && record.resetAt > now && record.count >= MAX_LOGIN_ATTEMPTS) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
      return;
    }

    const envEmail = process.env.STAFF_ADMIN_EMAIL?.trim().toLowerCase();
    const envPassword = process.env.STAFF_ADMIN_PASSWORD;
    let matchedStaff: { id: string; email: string; name: string; role: 'admin' } | null = null;

    if (envEmail && envPassword && constantTimeEqualText(email, envEmail)) {
      if (constantTimeEqualText(password, envPassword)) {
        matchedStaff = {
          id: 'staff-env-admin',
          email: envEmail,
          name: 'KEW X CPU Staff Admin',
          role: 'admin',
        };
      }
    } else {
      const account = storeDb.findStaffByEmail(email);
      if (account && verifyPassword(password, account.passwordHash)) {
        matchedStaff = {
          id: account.id,
          email: account.email,
          name: account.name,
          role: account.role,
        };
      }
    }

    if (!matchedStaff) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      failedLoginAttempts.set(throttleKey, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + LOGIN_WINDOW_MS,
      });
      res.status(401).json({ error: 'Invalid staff email or password.' });
      return;
    }

    failedLoginAttempts.delete(throttleKey);
    const token = issueStaffToken(matchedStaff, AUTH_SIGNING_SECRET);
    res.json({ token, staff: matchedStaff });
  });

  app.get('/api/auth/me', requireStaffAuth, (req: AuthenticatedRequest, res) => {
    const claims = req.staff!;
    res.json({
      staff: {
        id: claims.sub,
        email: claims.email,
        name: claims.name,
        role: claims.role,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const claims = extractStaffClaims(req);
    if (claims?.jti) {
      revokedTokenJtis.add(claims.jti);
    }
    res.json({ ok: true });
  });

  // Public Products Catalog
  app.get('/api/products', (_req, res) => {
    res.json({ products: storeDb.listProducts() });
  });

  // Protected Admin Database Summary
  app.get('/api/admin/database', requireStaffAuth, (_req, res) => {
    res.json({ database: storeDb.getSummary() });
  });

  // Protected Admin Product CRUD
  app.post('/api/products', requireStaffAuth, (req, res) => {
    const body = req.body as Partial<Product>;
    if (!body.name || !body.brand || !body.categoryId || typeof body.price !== 'number') {
      res
        .status(400)
        .json({ error: 'Missing required product fields (name, brand, categoryId, price).' });
      return;
    }

    const newProduct = storeDb.createProduct({
      ...body,
      name: body.name,
      brand: body.brand,
      categoryId: body.categoryId,
      price: body.price,
    });
    res.status(201).json({ product: newProduct });
  });

  app.put('/api/products/:id', requireStaffAuth, (req, res) => {
    const { id } = req.params;
    const body = req.body as Partial<Product>;
    const updated = storeDb.updateProduct(id, body);
    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product: updated });
  });

  app.delete('/api/products/:id', requireStaffAuth, (req, res) => {
    const { id } = req.params;
    const deleted = storeDb.deleteProduct(id);
    if (!deleted) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ deletedId: id });
  });

  // Orders API (public tracking omits payment slip data; slips stay protected for staff)
  app.get('/api/orders', (_req, res) => {
    const orders = storeDb.listOrders(false).map(({ hasPaymentSlip: _flag, ...publicOrder }) => publicOrder);
    res.json({ orders });
  });

  app.get('/api/admin/orders', requireStaffAuth, (_req, res) => {
    res.json({
      orders: storeDb.listOrders(false),
      database: storeDb.getSummary(),
    });
  });

  app.get('/api/admin/orders/:id/slip', requireStaffAuth, (req, res) => {
    const dataUrl = storeDb.getOrderSlipDataUrl(req.params.id);
    if (!dataUrl) {
      res.status(404).json({ error: 'Payment slip not found for this order.' });
      return;
    }
    res.json({ paymentSlipDataUrl: dataUrl });
  });

  app.post('/api/orders', (req, res) => {
    const body = req.body as {
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      shippingAddress?: string;
      postalCode?: string;
      notes?: string;
      paymentMethod?: Order['paymentMethod'];
      paymentSlipDataUrl?: string;
      items?: { productId: string; quantity: number }[];
    };

    if (
      !body.customerName?.trim() ||
      !body.customerPhone?.trim() ||
      !body.shippingAddress?.trim() ||
      !body.postalCode?.trim() ||
      !Array.isArray(body.items) ||
      body.items.length === 0
    ) {
      res.status(400).json({ error: 'Please complete all required customer shipping and cart details.' });
      return;
    }

    try {
      const created = storeDb.createOrder({
        customerName: body.customerName,
        customerPhone: body.customerPhone,
        customerEmail: body.customerEmail,
        shippingAddress: body.shippingAddress,
        postalCode: body.postalCode,
        notes: body.notes,
        paymentMethod: body.paymentMethod || 'PromptPay',
        paymentSlipDataUrl: body.paymentSlipDataUrl,
        items: body.items,
      });
      res.status(201).json({ order: created });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to place order.';
      res.status(400).json({ error: message });
    }
  });

  app.patch('/api/orders/:id/status', requireStaffAuth, (req, res) => {
    const { id } = req.params;
    const { status } = req.body as { status?: OrderStatus };
    if (!status || !ORDER_STATUS_SEQUENCE.includes(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const updated = storeDb.updateOrderStatus(id, status);
    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order: updated });
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KEW X CPU server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
