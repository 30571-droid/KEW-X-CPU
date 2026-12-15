import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BLUEPRINT_LIMITS,
  isValidFirestoreId,
  sanitizeBuildForFirestore,
  sanitizeOrderForFirestore,
  sanitizeProductForFirestore,
} from './src/firebase/validators';
import type { Order, Product } from './src/types/store';

test('firestore.rules enforces default deny, verified users, server timestamps, and all blueprint collections', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf-8');
  assert.ok(rules.includes("rules_version = '2';"));
  assert.ok(rules.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes('incoming().updatedAt == request.time'));
  assert.ok(rules.includes('incoming().createdAt == request.time'));
  assert.ok(rules.includes('match /products/{productId}'));
  assert.ok(rules.includes('match /orders/{orderId}'));
  assert.ok(rules.includes('match /items/{itemId}'));
  assert.ok(rules.includes('match /users/{userId}'));
  assert.ok(rules.includes('match /private/{docId}'));
  assert.ok(rules.includes('match /builds/{buildId}'));
  assert.ok(rules.includes('match /admins/{adminId}'));
});

test('isValidFirestoreId rejects ID poisoning payloads', () => {
  assert.equal(isValidFirestoreId('prod-gpu-rtx4070'), true);
  assert.equal(isValidFirestoreId('../etc/passwd'), false);
  assert.equal(isValidFirestoreId(''), false);
  assert.equal(isValidFirestoreId('a'.repeat(129)), false);
});

test('sanitizeProductForFirestore enforces blueprint maxLength and strips data-uri blobs', () => {
  const rawProduct: Product = {
    id: 'prod-test-1',
    sku: 'BAD SKU!@#',
    name: 'X'.repeat(240),
    brand: 'ASUS',
    categoryId: 'gpu',
    price: -10,
    originalPrice: 5000,
    stock: -3,
    warranty: '3Y',
    image: 'data:image/png;base64,AAAA',
    description: 'High performance GPU',
    specs: { VRAM: '12GB' },
    targetAudience: ['gamers'],
  };
  const clean = sanitizeProductForFirestore(rawProduct);
  assert.equal(BLUEPRINT_LIMITS.SKU_PATTERN.test(clean.sku as string), true);
  assert.equal((clean.name as string).length <= BLUEPRINT_LIMITS.PRODUCT_NAME_MAX, true);
  assert.equal((clean.price as number) >= 1, true);
  assert.equal((clean.stock as number) >= 0, true);
  assert.equal(clean.image, '');
});

test('sanitizeOrderForFirestore prevents total mismatch, base64 slip bloat, and invalid postal codes', () => {
  const order: Order = {
    id: 'ord-1',
    orderNumber: 'KXC-2026-9999',
    customerName: 'Somchai Test',
    customerPhone: '0812345678',
    shippingAddress: '123 Sukhumvit Road, Bangkok',
    postalCode: '10110',
    paymentMethod: 'PromptPay',
    paymentSlipDataUrl: 'data:image/png;base64,HUGEBLOB',
    subtotal: 5000,
    shippingFee: 0,
    total: 1, // tampered total
    status: 'Completed', // attempted shortcut
    items: [
      {
        productId: 'prod-gpu-1',
        productName: 'RTX 4070',
        sku: 'KXC-GPU-01',
        unitPrice: 5000,
        quantity: 1,
        image: '/src/assets/images/white_gpu_rtx_card_1796804940262.jpg',
      },
    ],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
  const { orderDoc, itemDocs } = sanitizeOrderForFirestore(order, 'user_abc_123');
  assert.equal(orderDoc.total, 5000);
  assert.equal(orderDoc.status, 'Pending');
  assert.equal(orderDoc.hasPaymentSlip, true);
  assert.equal('paymentSlipDataUrl' in orderDoc, false);
  assert.equal(itemDocs.length, 1);
  assert.equal(BLUEPRINT_LIMITS.POSTAL_CODE_PATTERN.test(orderDoc.postalCode as string), true);
});

test('sanitizeBuildForFirestore calculates totalPrice and bounds slots cleanly', () => {
  const build = sanitizeBuildForFirestore(
    'My Gaming Build',
    {
      cpu: {
        id: 'prod-cpu-1',
        sku: 'CPU-1',
        name: 'Ryzen 7',
        brand: 'AMD',
        categoryId: 'cpu',
        price: 11990,
        stock: 5,
        warranty: '3Y',
        image: '',
        description: 'CPU',
        specs: {},
        targetAudience: ['gamers'],
      },
    },
    450
  );
  assert.equal(build.totalPrice, 11990);
  assert.equal(build.estimatedWattage, 450);
  assert.deepEqual(build.slots, { cpu: 'prod-cpu-1' });
});
