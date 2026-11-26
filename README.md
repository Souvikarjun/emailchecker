# Postroom

Postroom is a desktop inbox for messages submitted by your other apps. It stores conversations and reply templates in MongoDB Atlas and sends replies through EmailJS.

## Run locally

Requirements: Node.js 18 or newer, a MongoDB Atlas database, and an EmailJS account with a configured service and email template.

1. Run `npm install`.
2. Copy `.env.example` to `.env` and set `MONGODB_URI`, `INBOUND_WEBHOOK_SECRET`, and the four `EMAILJS_*` values.
3. Start the API with `npm run api`.
4. In another terminal, start the app with `npm run dev` or `npm run tauri dev`.

The API listens on `127.0.0.1:3001`. The app uses that address by default. To deploy the API, bind it to a non-loopback `API_HOST`, set a long random `APP_ACCESS_TOKEN`, allow the app origin in `CORS_ORIGINS`, and serve the API over HTTPS. The app's Connection settings accept the API URL and token at runtime; the token is kept in session storage, not compiled into the app. A non-loopback API refuses to start without an access token.

## Send messages from your app

POST JSON to `/api/inbound` with the shared secret in `x-webhook-secret`. Both `email` and the capitalized `Email` field are accepted.

```json
{
	"name": "Alex",
	"Email": "alex@demo.com",
	"message": "Some messages",
	"subject": "Optional subject"
}
```

If no subject is provided, Postroom creates one from the sender's name. Keep the webhook secret in your app's server environment; do not put it in browser or mobile client code.

## Replies and templates

Incoming messages and their recipient addresses come from MongoDB; this app does not read an email mailbox. Replies are sent to the address stored on the selected MongoDB conversation using the configured EmailJS service, then saved on that conversation after EmailJS accepts them. Configure the EmailJS template with `{{to_email}}` as its recipient, `{{to_name}}` for the contact name, `{{reply_subject}}` for the subject, and `{{reply_message}}` for the reply body. The sender identity is configured in EmailJS, not taken from the incoming message. Keep the EmailJS keys in the API environment, never in the app. Templates are stored in MongoDB and can be created, edited, and deleted from the Templates view. Matching suggestions use each template's comma-separated trigger keywords against the incoming subject and message; they are keyword matches, not generated AI answers. Template bodies support `{{name}}`, `{{email}}`, and `{{subject}}` placeholders.

## API routes

- `GET /api/health` checks the database connection.
- `POST /api/inbound` accepts incoming app messages.
- `GET /api/emails` lists conversations; optional `q` and `status` query parameters filter results.
- `PATCH /api/emails/:id/read` marks a message as read.
- `POST /api/emails/:id/reply` sends and stores a reply.
- `GET`, `POST /api/templates`, `PUT /api/templates/:id`, and `DELETE /api/templates/:id` manage templates.

The Tauri desktop app and API are separate processes. For a packaged app, deploy the API to a reachable HTTPS host and enter its URL and access token in Connection settings.
