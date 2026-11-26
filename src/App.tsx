import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clock3,
  FileText,
  Inbox,
  MailCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Send,
  SendHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import "./App.css";

type Reply = {
  subject: string;
  message: string;
  sentAt: string;
};

type EmailItem = {
  _id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "new" | "read" | "replied";
  receivedAt: string;
  replies: Reply[];
};

type EmailTemplate = {
  _id: string;
  name: string;
  category: string;
  triggerTerms: string[];
  subject: string;
  body: string;
};

type View = "inbox" | "replied" | "templates";

const DEFAULT_API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:3001/api";

const demoEmails: EmailItem[] = [
  {
    _id: "demo-1",
    name: "Alex Morgan",
    email: "alex@demo.com",
    subject: "Question about the team plan",
    message:
      "Hi there,\n\nWe are a small team of six and are looking at your product. Could you share a little more about what is included in the team plan and whether there is a monthly option?\n\nThanks,\nAlex",
    status: "new",
    receivedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    replies: [],
  },
  {
    _id: "demo-2",
    name: "Maya Chen",
    email: "maya@northstar.io",
    subject: "A few onboarding questions",
    message:
      "Hello! We have just started exploring the app and I had a couple of questions about importing our existing data. Is there a guide you recommend, or someone on your team who could point us in the right direction?",
    status: "new",
    receivedAt: new Date(Date.now() - 1000 * 60 * 76).toISOString(),
    replies: [],
  },
  {
    _id: "demo-3",
    name: "Jordan Lee",
    email: "jordan@studio.test",
    subject: "Invoice for October",
    message:
      "Hi, could you send me a copy of our October invoice? I need it for our monthly bookkeeping. Thank you!",
    status: "read",
    receivedAt: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
    replies: [],
  },
  {
    _id: "demo-4",
    name: "Sam Rivera",
    email: "sam@fieldnotes.co",
    subject: "Really enjoying the product",
    message:
      "Just wanted to say the latest update has made our workflow so much smoother. The saved views are exactly what our team needed. Keep up the good work!",
    status: "replied",
    receivedAt: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
    replies: [
      {
        subject: "Re: Really enjoying the product",
        message: "Thanks for taking the time to share this, Sam. It means a lot to the team!",
        sentAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      },
    ],
  },
];

const demoTemplates: EmailTemplate[] = [
  {
    _id: "template-1",
    name: "Plan details",
    category: "Sales",
    triggerTerms: ["plan", "pricing", "price", "monthly", "team"],
    subject: "A little more about our plans",
    body: "Hi {{name}},\n\nThanks for reaching out. Our plans are designed to grow with your team. I would be happy to walk you through the options and find the right fit.\n\nWould you be available for a quick call this week?\n\nBest,\nYour support team",
  },
  {
    _id: "template-2",
    name: "Getting started",
    category: "Onboarding",
    triggerTerms: ["onboarding", "import", "setup", "getting started", "guide"],
    subject: "Let's get you started",
    body: "Hi {{name}},\n\nWelcome aboard! Here is our getting-started guide: [add link]. It covers the key steps for bringing your team and data into the app.\n\nIf anything is unclear, just reply here and I will help.\n\nBest,\nYour support team",
  },
  {
    _id: "template-3",
    name: "Send an invoice",
    category: "Billing",
    triggerTerms: ["invoice", "billing", "receipt", "payment"],
    subject: "Your invoice is on its way",
    body: "Hi {{name}},\n\nOf course. I have attached a copy of your invoice here. Let me know if you need anything else for your records.\n\nBest,\nYour support team",
  },
  {
    _id: "template-4",
    name: "Thanks for the kind words",
    category: "Feedback",
    triggerTerms: ["thanks", "love", "enjoying", "feedback", "great"],
    subject: "Re: {{subject}}",
    body: "Hi {{name}},\n\nThank you for taking the time to share this. I am glad the app is making a difference for your team, and I will pass your kind words along.\n\nAll the best,\nYour support team",
  },
];

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const apiUrl = sessionStorage.getItem("postroomApiUrl") ?? DEFAULT_API_URL;
  const accessToken = sessionStorage.getItem("postroomApiToken");
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

function formatTime(value: string) {
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function initials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function personalize(text: string, email: EmailItem) {
  return text
    .replace(/\{\{name\}\}/g, email.name.split(" ")[0])
    .replace(/\{\{email\}\}/g, email.email)
    .replace(/\{\{subject\}\}/g, email.subject);
}

function App() {
  const [view, setView] = useState<View>("inbox");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("postroomSidebarCollapsed") === "true");
  const [emails, setEmails] = useState(demoEmails);
  const [templates, setTemplates] = useState(demoTemplates);
  const [connected, setConnected] = useState(false);
  const [activeEmailId, setActiveEmailId] = useState<string | null>("demo-1");
  const [apiUrl, setApiUrl] = useState(() => sessionStorage.getItem("postroomApiUrl") ?? DEFAULT_API_URL);
  const [apiToken, setApiToken] = useState(() => sessionStorage.getItem("postroomApiToken") ?? "");
  const [showConnectionDialog, setShowConnectionDialog] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [search, setSearch] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");
  const [replySubject, setReplySubject] = useState(`Re: ${demoEmails[0].subject}`);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateCategory, setTemplateCategory] = useState("Support");
  const [templateTerms, setTemplateTerms] = useState("");
  const [templateSubject, setTemplateSubject] = useState("");
  const [templateBody, setTemplateBody] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<EmailItem[]>("/emails"),
      apiRequest<EmailTemplate[]>("/templates"),
    ])
      .then(([remoteEmails, remoteTemplates]) => {
        if (!active) return;
        setEmails(remoteEmails);
        setTemplates(remoteTemplates);
        setConnected(true);
        setActiveEmailId(remoteEmails[0]?._id ?? null);
        setReplySubject(remoteEmails[0]
          ? (remoteEmails[0].subject.toLowerCase().startsWith("re:") ? remoteEmails[0].subject : `Re: ${remoteEmails[0].subject}`)
          : "");
      })
      .catch(() => {
        if (active) setConnected(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeEmail = emails.find((email) => email._id === activeEmailId) ?? null;
  const filteredEmails = useMemo(() => {
    const query = search.trim().toLowerCase();
    return emails
      .filter((email) => (view === "replied" ? email.status === "replied" : email.status !== "replied"))
      .filter((email) =>
        !query ||
        `${email.name} ${email.email} ${email.subject} ${email.message}`.toLowerCase().includes(query),
      )
      .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  }, [emails, search, view]);
  const filteredTemplates = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    return templates.filter((template) =>
      !query ||
      `${template.name} ${template.category} ${template.triggerTerms.join(" ")} ${template.subject} ${template.body}`
        .toLowerCase()
        .includes(query),
    );
  }, [templateSearch, templates]);
  const suggestions = activeEmail
    ? templates
        .map((template) => ({
          template,
          score: template.triggerTerms.filter((term) =>
            `${activeEmail.subject} ${activeEmail.message}`.toLowerCase().includes(term.toLowerCase()),
          ).length,
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 2)
    : [];

  async function connectWorkspace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConnecting(true);
    setConnectionError("");
    const normalizedUrl = apiUrl.trim().replace(/\/+$/, "");
    sessionStorage.setItem("postroomApiUrl", normalizedUrl);
    sessionStorage.setItem("postroomApiToken", apiToken.trim());
    try {
      const [remoteEmails, remoteTemplates] = await Promise.all([
        apiRequest<EmailItem[]>("/emails"),
        apiRequest<EmailTemplate[]>("/templates"),
      ]);
      setEmails(remoteEmails);
      setTemplates(remoteTemplates);
      setConnected(true);
      setActiveEmailId(remoteEmails[0]?._id ?? null);
      setReplySubject(remoteEmails[0]
        ? (remoteEmails[0].subject.toLowerCase().startsWith("re:") ? remoteEmails[0].subject : `Re: ${remoteEmails[0].subject}`)
        : "");
      setReply("");
      setShowConnectionDialog(false);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Could not connect to this API.");
    } finally {
      setConnecting(false);
    }
  }

  async function selectEmail(email: EmailItem) {
    setActiveEmailId(email._id);
    setReplySubject(email.subject.toLowerCase().startsWith("re:") ? email.subject : `Re: ${email.subject}`);
    setReply("");
    if (connected && email.status === "new") {
      try {
        await apiRequest<EmailItem>(`/emails/${email._id}/read`, { method: "PATCH" });
        setEmails((current) => current.map((item) => item._id === email._id ? { ...item, status: "read" } : item));
      } catch {
        setNotice("Could not update this message status.");
      }
    }
  }

  function useTemplate(template: EmailTemplate) {
    if (!activeEmail) return;
    setReplySubject(personalize(template.subject, activeEmail));
    setReply(personalize(template.body, activeEmail));
    setNotice(`${template.name} added to your reply`);
  }

  async function sendReply() {
    if (!activeEmail || !reply.trim() || !connected) return;
    setSending(true);
    setNotice("");
    try {
      const updated = await apiRequest<EmailItem>(`/emails/${activeEmail._id}/reply`, {
        method: "POST",
        body: JSON.stringify({
          subject: replySubject.trim(),
          message: reply.trim(),
        }),
      });
      setEmails((current) => current.map((email) => email._id === updated._id ? updated : email));
      setReply("");
      setNotice("Reply sent");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not send this reply.");
    } finally {
      setSending(false);
    }
  }

  function startNewTemplate() {
    setEditingTemplate(null);
    setTemplateName("");
    setTemplateCategory("Support");
    setTemplateTerms("");
    setTemplateSubject("");
    setTemplateBody("");
  }

  function editTemplate(template: EmailTemplate) {
    setEditingTemplate(template);
    setTemplateName(template.name);
    setTemplateCategory(template.category);
    setTemplateTerms(template.triggerTerms.join(", "));
    setTemplateSubject(template.subject);
    setTemplateBody(template.body);
  }

  async function saveTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!connected) {
      setNotice("Connect the API to save templates to your database.");
      return;
    }
    const payload = {
      name: templateName.trim(),
      category: templateCategory.trim(),
      triggerTerms: templateTerms.split(",").map((term) => term.trim()).filter(Boolean),
      subject: templateSubject.trim(),
      body: templateBody.trim(),
    };
    try {
      const saved = await apiRequest<EmailTemplate>(
        editingTemplate ? `/templates/${editingTemplate._id}` : "/templates",
        { method: editingTemplate ? "PUT" : "POST", body: JSON.stringify(payload) },
      );
      setTemplates((current) => editingTemplate
        ? current.map((template) => template._id === saved._id ? saved : template)
        : [saved, ...current]);
      setEditingTemplate(saved);
      setNotice("Template saved");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save this template.");
    }
  }

  async function deleteTemplate() {
    if (!connected || !editingTemplate) return;
    try {
      await apiRequest<{ success: boolean }>(`/templates/${editingTemplate._id}`, { method: "DELETE" });
      setTemplates((current) => current.filter((template) => template._id !== editingTemplate._id));
      startNewTemplate();
      setNotice("Template deleted");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not delete this template.");
    }
  }

  return (
    <main className="app-shell">
      <aside className={sidebarCollapsed ? "sidebar collapsed" : "sidebar"}>
        <div className="brand-lockup">
          <div className="brand-mark"><MailCheck size={19} strokeWidth={2.2} /></div>
          <div className="brand-copy"><strong>postroom</strong><span>YOUR APP INBOX</span></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={view === "inbox" ? "nav-item active" : "nav-item"} aria-label="Inbox" title="Inbox" onClick={() => setView("inbox")}>
            <Inbox size={17} /><span>Inbox</span><span className="nav-count">{emails.filter((email) => email.status !== "replied").length}</span>
          </button>
          <button className={view === "replied" ? "nav-item active" : "nav-item"} aria-label="Replied" title="Replied" onClick={() => setView("replied")}>
            <Send size={17} /><span>Replied</span>
          </button>
          <button className={view === "templates" ? "nav-item active" : "nav-item"} aria-label="Templates" title="Templates" onClick={() => setView("templates")}>
            <FileText size={17} /><span>Templates</span><span className="nav-count">{templates.length}</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button className="connection-card" aria-label="Connection settings" title="Connection settings" onClick={() => { setConnectionError(""); setShowConnectionDialog(true); }}>
            <span className={connected ? "connection-dot online" : "connection-dot"} />
            <div><strong>{connected ? "Database connected" : "Demo workspace"}</strong><span>{connected ? "MongoDB Atlas" : "API not connected"}</span></div>
          </button>
          <div className="profile-row"><div className="profile-avatar">Y</div><div><strong>Your workspace</strong><span>Support team</span></div><ChevronDown size={15} /></div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="topbar-leading">
            <button
              className="sidebar-toggle"
              type="button"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setSidebarCollapsed((current) => {
                const next = !current;
                localStorage.setItem("postroomSidebarCollapsed", String(next));
                return next;
              })}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
            <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{view === "templates" ? "Templates" : view === "replied" ? "Replied" : "Inbox"}</strong></div>
          </div>
          <div className="topbar-right">
            <span className={connected ? "status-pill connected" : "status-pill"}><span />{connected ? "Live connection" : "Demo mode"}</span>
            <div className="topbar-date">{new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}</div>
          </div>
        </header>

        {view === "templates" ? (
          <section className="templates-page">
            <div className="page-heading">
              <div><span className="eyebrow">YOUR REPLY LIBRARY</span><h1>Email templates</h1><p>Save thoughtful replies and find the right one in seconds.</p></div>
              <button className="button-primary" onClick={startNewTemplate}><Plus size={16} /> New template</button>
            </div>
            <div className="template-workspace">
              <div className="template-list-panel">
                <label className="search-box"><Search size={16} /><input value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} placeholder="Search templates" /></label>
                <div className="template-list-heading">SAVED TEMPLATES <span>{filteredTemplates.length}</span></div>
                <div className="template-list">
                  {filteredTemplates.map((template) => (
                    <button className={editingTemplate?._id === template._id ? "template-list-item selected" : "template-list-item"} key={template._id} onClick={() => editTemplate(template)}>
                      <span className="template-icon"><FileText size={16} /></span><span className="template-list-copy"><strong>{template.name}</strong><small>{template.category} · {template.triggerTerms.slice(0, 2).join(", ") || "No keywords"}</small></span><ChevronDown className="template-chevron" size={15} />
                    </button>
                  ))}
                  {filteredTemplates.length === 0 && <p className="empty-note">No templates match that search.</p>}
                </div>
              </div>
              <form className="template-editor" onSubmit={saveTemplate}>
                <div className="editor-heading"><div><span className="eyebrow">{editingTemplate ? "EDIT TEMPLATE" : "NEW TEMPLATE"}</span><h2>{editingTemplate?.name ?? "Create a template"}</h2></div>{editingTemplate && <button className="icon-button danger" type="button" title="Delete template" onClick={deleteTemplate}><X size={17} /></button>}</div>
                <div className="form-grid">
                  <label className="field-label">Template name<input required value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="e.g. Plan details" /></label>
                  <label className="field-label">Category<input required value={templateCategory} onChange={(event) => setTemplateCategory(event.target.value)} placeholder="Support" /></label>
                </div>
                <label className="field-label">Matching keywords <span className="field-hint">Separate with commas</span><input value={templateTerms} onChange={(event) => setTemplateTerms(event.target.value)} placeholder="pricing, plan, monthly" /></label>
                <label className="field-label">Subject<input required value={templateSubject} onChange={(event) => setTemplateSubject(event.target.value)} placeholder="A little more about our plans" /></label>
                <label className="field-label">Reply body<textarea required rows={8} value={templateBody} onChange={(event) => setTemplateBody(event.target.value)} placeholder="Write your reusable reply..." /></label>
                <div className="editor-footer"><span>{connected ? <>Use <code>{"{{name}}"}</code> to personalize a greeting.</> : "Connect the API to save templates."}</span><button className="button-primary" type="submit" disabled={!connected}><Check size={16} /> Save template</button></div>
              </form>
            </div>
          </section>
        ) : (
          <section className="inbox-page">
            <div className="inbox-heading">
              <div><span className="eyebrow">YOUR CUSTOMER CONVERSATIONS</span><h1>{view === "replied" ? "Replied" : "Inbox"}<span className="heading-count">{filteredEmails.length}</span></h1></div>
              <label className="search-box inbox-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search messages" /><kbd>/</kbd></label>
            </div>
            {!connected && <div className="demo-banner"><span><Sparkles size={16} /> You’re viewing sample conversations.</span><span>Connect the API to sync, save and send emails.</span></div>}
            <div className="inbox-layout">
              <section className="message-list" aria-label="Email messages">
                <div className="list-toolbar"><span>{view === "replied" ? "REPLIED MESSAGES" : "ALL MESSAGES"}</span><button className="sort-button">Newest first <ChevronDown size={14} /></button></div>
                {filteredEmails.map((email) => (
                  <button className={activeEmailId === email._id ? "message-row selected" : "message-row"} key={email._id} onClick={() => void selectEmail(email)}>
                    <span className={`avatar avatar-${(email.name.charCodeAt(0) % 5) + 1}`}>{initials(email.name)}</span>
                    <span className="message-row-content"><span className="message-row-top"><strong>{email.name}</strong><time>{formatTime(email.receivedAt)}</time></span><span className="message-subject">{email.subject}</span><span className="message-preview">{email.message.replace(/\s+/g, " ")}</span></span>
                    {email.status === "new" && <span className="unread-dot" aria-label="Unread" />}
                  </button>
                ))}
                {filteredEmails.length === 0 && <div className="empty-list"><Inbox size={21} /><strong>Nothing here yet</strong><span>New messages from your app will show up here.</span></div>}
                <div className="list-footer">Showing {filteredEmails.length} {filteredEmails.length === 1 ? "conversation" : "conversations"}</div>
              </section>

              <section className="conversation-panel">
                {activeEmail ? (
                  <>
                    <div className="conversation-header">
                      <div><div className="subject-line"><h2>{activeEmail.subject}</h2><button className="icon-button" title="More message actions"><ChevronDown size={17} /></button></div><div className="sender-line"><span className={`avatar avatar-small avatar-${(activeEmail.name.charCodeAt(0) % 5) + 1}`}>{initials(activeEmail.name)}</span><strong>{activeEmail.name}</strong><span className="sender-email">&lt;{activeEmail.email}&gt;</span><span className="sender-to">to you</span></div></div>
                      <div className="received-time"><Clock3 size={14} />{formatTime(activeEmail.receivedAt)}</div>
                    </div>
                    <div className="conversation-scroll">
                      <article className="incoming-message"><p>{activeEmail.message}</p><div className="message-signature">{activeEmail.name}<br /><a href={`mailto:${activeEmail.email}`}>{activeEmail.email}</a></div></article>
                      {activeEmail.replies.map((item, index) => <article className="sent-message" key={`${item.sentAt}-${index}`}><div className="sent-message-heading"><span><Send size={13} /> You replied</span><time>{formatTime(item.sentAt)}</time></div><p>{item.message}</p></article>)}
                    </div>
                    {view !== "replied" && <div className="reply-area">
                      {suggestions.length > 0 && <div className="suggestion-strip"><div className="suggestion-title"><Sparkles size={14} /><span>GOOD FIT FOR THIS EMAIL</span></div><div className="suggestion-chips">{suggestions.map(({ template }) => <button key={template._id} onClick={() => useTemplate(template)}><span>{template.name}</span><ArrowLeft size={13} /></button>)}</div></div>}
                      <div className="reply-composer"><div className="reply-to"><span>To</span><strong>{activeEmail.name}</strong><span className="sender-email">&lt;{activeEmail.email}&gt;</span></div><label className="reply-subject"><span>Subject</span><input aria-label="Reply subject" value={replySubject} onChange={(event) => setReplySubject(event.target.value)} /></label><textarea aria-label="Write a reply" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a thoughtful reply..." /><div className="composer-footer"><button className="template-shortcut" onClick={() => setView("templates")}><FileText size={15} /> Templates</button><div className="send-controls"><span>{notice}</span><button className="send-button" disabled={!connected || !reply.trim() || !replySubject.trim() || sending} onClick={() => void sendReply()}>{sending ? "Sending..." : "Send reply"}<SendHorizontal size={15} /></button></div></div></div>
                    </div>}
                  </>
                ) : <div className="conversation-empty"><div className="empty-mark"><Inbox size={23} /></div><h2>Select a conversation</h2><p>Choose an email from your inbox to read and reply.</p></div>}
              </section>
            </div>
          </section>
        )}
      </section>
      {showConnectionDialog && <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowConnectionDialog(false); }}>
        <section className="connection-dialog" role="dialog" aria-modal="true" aria-labelledby="connection-title">
          <div className="dialog-heading"><div><span className="eyebrow">WORKSPACE CONNECTION</span><h2 id="connection-title">Connect your inbox</h2></div><button className="icon-button" type="button" title="Close" aria-label="Close" onClick={() => setShowConnectionDialog(false)}><X size={17} /></button></div>
          <p>Enter the URL for your Postroom API. Access tokens stay in this app session and are not included in the frontend build.</p>
          <form onSubmit={(event) => void connectWorkspace(event)}>
            <label className="field-label">API URL<input required type="url" value={apiUrl} onChange={(event) => setApiUrl(event.target.value)} placeholder="https://inbox.example.com/api" /></label>
            <label className="field-label">Access token <span className="field-hint">Required when the API is hosted remotely</span><input type="password" autoComplete="off" value={apiToken} onChange={(event) => setApiToken(event.target.value)} placeholder="Workspace access token" /></label>
            {connectionError && <p className="connection-error" role="alert">{connectionError}</p>}
            <div className="dialog-actions"><button className="button-secondary" type="button" onClick={() => setShowConnectionDialog(false)}>Cancel</button><button className="button-primary" type="submit" disabled={connecting}>{connecting ? "Connecting..." : "Connect"}</button></div>
          </form>
        </section>
      </div>}
      <div className="mobile-notice">{notice && <span>{notice}</span>}</div>
    </main>
  );
}

export default App;
