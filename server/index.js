import "dotenv/config";
import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";

const app = express();
const port = Number(process.env.API_PORT ?? 3001);
const host = process.env.API_HOST ?? "127.0.0.1";
const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:1420,tauri://localhost,http://tauri.localhost,https://tauri.localhost")
  .split(",")
  .map((origin) => origin.trim());

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS"));
  },
}));
app.use(express.json({ limit: "1mb" }));

const replySchema = new mongoose.Schema({
  subject: { type: String, required: true, maxlength: 300 },
  message: { type: String, required: true, maxlength: 20000 },
  sentAt: { type: Date, default: Date.now },
}, { _id: false });

const emailSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  subject: { type: String, required: true, trim: true, maxlength: 300 },
  message: { type: String, required: true, maxlength: 20000 },
  status: { type: String, enum: ["new", "read", "replied"], default: "new" },
  receivedAt: { type: Date, default: Date.now },
  readAt: { type: Date, default: null },
  replies: { type: [replySchema], default: [] },
}, { timestamps: true });

emailSchema.index({ receivedAt: -1 });
emailSchema.index({ email: 1, receivedAt: -1 });

const templateSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true, maxlength: 60 },
  triggerTerms: { type: [String], default: [] },
  subject: { type: String, required: true, trim: true, maxlength: 300 },
  body: { type: String, required: true, maxlength: 20000 },
}, { timestamps: true });

const Email = mongoose.model("Email", emailSchema);
const EmailTemplate = mongoose.model("EmailTemplate", templateSchema);

function validObjectId(id, response) {
  if (mongoose.isValidObjectId(id)) return true;
  response.status(400).json({ error: "Invalid id" });
  return false;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasValidEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function checkWebhookSecret(request, response) {
  const expected = process.env.INBOUND_WEBHOOK_SECRET;
  if (!expected) {
    response.status(503).json({ error: "Inbound webhook is not configured" });
    return false;
  }
  const supplied = request.get("x-webhook-secret") ?? "";
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    response.status(401).json({ error: "Invalid webhook secret" });
    return false;
  }
  return true;
}

function requireWorkspaceAccess(request, response, next) {
  const expected = process.env.APP_ACCESS_TOKEN;
  if (!expected) return next();
  const supplied = request.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  if (expectedBuffer.length !== suppliedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    return response.status(401).json({ error: "A valid workspace access token is required" });
  }
  return next();
}

app.get("/api/health", (_request, response) => {
  response.json({ connected: mongoose.connection.readyState === 1 });
});

app.post("/api/inbound", async (request, response, next) => {
  if (!checkWebhookSecret(request, response)) return;
  try {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    const email = request.body.email ?? request.body.Email;
    const message = typeof request.body.message === "string" ? request.body.message.trim() : "";
    const subject = typeof request.body.subject === "string" && request.body.subject.trim()
      ? request.body.subject.trim()
      : `Message from ${name || "your app"}`;

    if (!name || name.length > 120 || !hasValidEmail(email) || !message || message.length > 20000 || subject.length > 300) {
      return response.status(400).json({ error: "Provide a valid name, email, message, and optional subject" });
    }

    const saved = await Email.create({ name, email, subject, message });
    return response.status(201).json(saved);
  } catch (error) {
    return next(error);
  }
});

app.use("/api/emails", requireWorkspaceAccess);
app.use("/api/templates", requireWorkspaceAccess);

app.get("/api/emails", async (request, response, next) => {
  try {
    const filter = {};
    if (["new", "read", "replied"].includes(request.query.status)) filter.status = request.query.status;
    if (typeof request.query.q === "string" && request.query.q.trim()) {
      const query = new RegExp(escapeRegex(request.query.q.trim().slice(0, 100)), "i");
      filter.$or = [{ name: query }, { email: query }, { subject: query }, { message: query }];
    }
    const emails = await Email.find(filter).sort({ receivedAt: -1 }).limit(200).lean();
    return response.json(emails);
  } catch (error) {
    return next(error);
  }
});

app.patch("/api/emails/:id/read", async (request, response, next) => {
  if (!validObjectId(request.params.id, response)) return;
  try {
    const email = await Email.findByIdAndUpdate(
      request.params.id,
      { $set: { status: "read", readAt: new Date() } },
      { new: true, runValidators: true },
    ).lean();
    if (!email) return response.status(404).json({ error: "Email not found" });
    return response.json(email);
  } catch (error) {
    return next(error);
  }
});

app.post("/api/emails/:id/reply", async (request, response, next) => {
  if (!validObjectId(request.params.id, response)) return;
  const message = typeof request.body.message === "string" ? request.body.message.trim() : "";
  const subject = typeof request.body.subject === "string" ? request.body.subject.trim() : "";
  if (!message || message.length > 20000 || !subject || subject.length > 300) {
    return response.status(400).json({ error: "A subject and reply message are required" });
  }
  if (!process.env.EMAILJS_SERVICE_ID || !process.env.EMAILJS_TEMPLATE_ID || !process.env.EMAILJS_PUBLIC_KEY || !process.env.EMAILJS_PRIVATE_KEY) {
    return response.status(503).json({ error: "EmailJS is not configured. Add its service, template, public key, and private key to the API environment." });
  }

  try {
    const email = await Email.findById(request.params.id);
    if (!email) return response.status(404).json({ error: "Email not found" });

    const emailJsResponse = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: process.env.EMAILJS_SERVICE_ID,
        template_id: process.env.EMAILJS_TEMPLATE_ID,
        user_id: process.env.EMAILJS_PUBLIC_KEY,
        accessToken: process.env.EMAILJS_PRIVATE_KEY,
        template_params: {
          to_email: email.email,
          to_name: email.name,
          reply_subject: subject,
          reply_message: message,
        },
      }),
    });
    if (!emailJsResponse.ok) {
      const details = await emailJsResponse.text();
      console.error(`EmailJS send failed (${emailJsResponse.status}):`, details);
      return response.status(502).json({ error: "EmailJS could not send the reply. Check the EmailJS service and template configuration." });
    }

    email.replies.push({ subject, message, sentAt: new Date() });
    email.status = "replied";
    await email.save();
    return response.json(email);
  } catch (error) {
    return next(error);
  }
});

app.get("/api/templates", async (_request, response, next) => {
  try {
    const templates = await EmailTemplate.find().sort({ updatedAt: -1 }).lean();
    return response.json(templates);
  } catch (error) {
    return next(error);
  }
});

app.post("/api/templates", async (request, response, next) => {
  try {
    const template = await EmailTemplate.create(request.body);
    return response.status(201).json(template);
  } catch (error) {
    return next(error);
  }
});

app.put("/api/templates/:id", async (request, response, next) => {
  if (!validObjectId(request.params.id, response)) return;
  try {
    const template = await EmailTemplate.findByIdAndUpdate(
      request.params.id,
      request.body,
      { new: true, runValidators: true },
    ).lean();
    if (!template) return response.status(404).json({ error: "Template not found" });
    return response.json(template);
  } catch (error) {
    return next(error);
  }
});

app.delete("/api/templates/:id", async (request, response, next) => {
  if (!validObjectId(request.params.id, response)) return;
  try {
    const template = await EmailTemplate.findByIdAndDelete(request.params.id);
    if (!template) return response.status(404).json({ error: "Template not found" });
    return response.json({ success: true });
  } catch (error) {
    return next(error);
  }
});

app.use((error, _request, response, _next) => {
  console.error(error);
  if (error.name === "ValidationError" || error.name === "CastError") {
    return response.status(400).json({ error: error.message });
  }
  return response.status(500).json({ error: "The API could not complete this request" });
});

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is required. Copy .env.example to .env and configure MongoDB Atlas.");
  process.exit(1);
}
if (!new Set(["127.0.0.1", "::1", "localhost"]).has(host) && !process.env.APP_ACCESS_TOKEN) {
  console.error("APP_ACCESS_TOKEN is required when the API binds to a non-loopback host.");
  process.exit(1);
}

mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    app.listen(port, host, () => {
      console.log(`Postroom API listening on http://${host}:${port}`);
    });
  })
  .catch((error) => {
    console.error("Could not connect to MongoDB:", error.message);
    process.exit(1);
  });