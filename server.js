require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const isProduction = String(process.env.MIDTRANS_IS_PRODUCTION).toLowerCase() === "true";
const midtransBase = isProduction
  ? "https://app.midtrans.com"
  : "https://app.sandbox.midtrans.com";

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const categories = ["Roblox", "Growtopia"];

// Demo catalog. Set real package names and prices in the admin panel before accepting orders.
let products = [
  { id: "roblox-1", category: "Roblox", name: "Robux - Paket custom", price: 0, active: true },
  { id: "growtopia-1", category: "Growtopia", name: "Growtopia - Paket custom", price: 0, active: true }
];
const orders = new Map();

function adminAuth(req, res, next) {
  const supplied = req.headers["x-admin-password"];
  if (!process.env.ADMIN_PASSWORD || supplied !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Password admin tidak valid." });
  }
  next();
}
function midtransConfigured() {
  return Boolean(process.env.MIDTRANS_SERVER_KEY && !process.env.MIDTRANS_SERVER_KEY.includes("REPLACE_ME"));
}
function rupiah(value) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}

app.get("/api/config", (_req, res) => {
  res.json({ brand: "JSTORE", categories, clientKey: process.env.MIDTRANS_CLIENT_KEY || "", isProduction });
});
app.get("/api/products", (_req, res) => {
  res.json(products.filter(p => p.active));
});

// Create QRIS payment using Midtrans Snap. Never expose the Server Key to the browser.
app.post("/api/checkout", async (req, res) => {
  try {
    if (!midtransConfigured()) return res.status(503).json({ error: "Pembayaran belum aktif. Admin perlu mengisi MIDTRANS_SERVER_KEY di file .env." });
    const { productId, playerId, contact } = req.body || {};
    const product = products.find(p => p.id === productId && p.active);
    if (!product) return res.status(400).json({ error: "Produk tidak ditemukan atau sedang nonaktif." });
    if (!Number.isInteger(product.price) || product.price < 1000) return res.status(400).json({ error: "Harga produk belum diatur oleh admin (minimal Rp1.000)." });
    if (!playerId || String(playerId).trim().length < 2) return res.status(400).json({ error: "Isi User ID / tujuan top-up." });

    const orderId = `JSTORE-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const payload = {
      transaction_details: { order_id: orderId, gross_amount: product.price },
      item_details: [{ id: product.id, price: product.price, quantity: 1, name: product.name.slice(0, 50) }],
      customer_details: { first_name: String(playerId).slice(0, 50), email: contact && String(contact).includes("@") ? String(contact).slice(0, 100) : undefined },
      enabled_payments: ["qris"],
      callbacks: { finish: `${BASE_URL}/?order=${encodeURIComponent(orderId)}` }
    };
    const auth = Buffer.from(`${process.env.MIDTRANS_SERVER_KEY}:`).toString("base64");
    const response = await fetch(`${midtransBase}/snap/v1/transactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json", "Authorization": `Basic ${auth}` },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) return res.status(502).json({ error: data.error_messages?.join(", ") || "Gagal membuat pembayaran QRIS." });

    orders.set(orderId, {
      orderId, productId, productName: product.name, price: product.price,
      playerId: String(playerId), contact: contact || "", status: "pending",
      fulfillmentStatus: "Belum dikirim",
      createdAt: new Date().toISOString(), snapToken: data.token
    });
    res.json({ orderId, token: data.token, redirectUrl: data.redirect_url, price: product.price });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Terjadi kesalahan saat membuat pesanan." });
  }
});

// Midtrans sends a server-to-server notification here.
// Signature validation is required before trusting the notification.
app.post("/api/midtrans/notification", async (req, res) => {
  try {
    const n = req.body || {};
    const raw = `${n.order_id}${n.status_code}${n.gross_amount}${process.env.MIDTRANS_SERVER_KEY || ""}`;
    const expected = crypto.createHash("sha512").update(raw).digest("hex");
    if (!n.signature_key || expected !== n.signature_key) return res.status(403).json({ error: "Invalid signature" });

    const order = orders.get(n.order_id);
    if (order) {
      if (n.transaction_status === "settlement" || n.transaction_status === "capture") order.status = "paid";
      else if (["deny", "cancel", "expire"].includes(n.transaction_status)) order.status = "failed";
      else order.status = n.transaction_status || "pending";

      // Manual fulfillment: admin sends the purchased item after confirming payment.
      // Never send an item based only on the browser redirect.
    }
    res.status(200).json({ received: true });
  } catch (err) {
    res.status(500).json({ error: "Notification processing failed" });
  }
});

app.get("/api/order/:id", (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan pada sesi server ini." });
  res.json({ orderId: order.orderId, productName: order.productName, price: order.price, playerId: order.playerId, status: order.status });
});

// Admin endpoints
app.post("/api/admin/login", (req, res) => {
  if (!process.env.ADMIN_PASSWORD || req.body?.password !== process.env.ADMIN_PASSWORD) return res.status(401).json({ error: "Password salah." });
  res.json({ ok: true });
});
app.get("/api/admin/products", adminAuth, (_req, res) => res.json(products));
app.put("/api/admin/products/:id", adminAuth, (req, res) => {
  const p = products.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: "Produk tidak ditemukan." });
  const { name, price, active, category } = req.body || {};
  if (name !== undefined) p.name = String(name).slice(0, 80);
  if (price !== undefined) {
    const parsed = Number(price);
    if (!Number.isInteger(parsed) || parsed < 0) return res.status(400).json({ error: "Harga harus angka bulat >= 0." });
    p.price = parsed;
  }
  if (active !== undefined) p.active = Boolean(active);
  if (category !== undefined && categories.includes(category)) p.category = category;
  res.json(p);
});
app.get("/api/admin/orders", adminAuth, (_req, res) => {
  res.json([...orders.values()].sort((a,b) => b.createdAt.localeCompare(a.createdAt)));
});


app.post("/api/admin/orders/:id/fulfilled", adminAuth, (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) return res.status(404).json({ error: "Pesanan tidak ditemukan." });
  if (order.status !== "paid") return res.status(400).json({ error: "Pesanan belum terverifikasi lunas." });
  order.fulfillmentStatus = "Sudah dikirim";
  order.fulfilledAt = new Date().toISOString();
  res.json({ ok: true, fulfillmentStatus: order.fulfillmentStatus });
});

app.listen(PORT, () => console.log(`JSTORE running at ${BASE_URL}`));
