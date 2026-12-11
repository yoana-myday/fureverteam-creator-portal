"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { CreatorSubmission, InvoiceStatus } from "@/lib/submission-store";
import { createInvoicePdfBlob, getInvoiceFileName } from "@/lib/invoice-pdf";

type AdminResponse = {
  staff: { id: string; role: "finance" | "reviewer" };
  reviews: Array<{ invoice_id: string; reviewer_id: string; decision: string; started_at: string; completed_at: string | null; state: string }>;
  submissions: CreatorSubmission[];
  metrics: {
    paidTotal: number;
    pendingPaymentTotal: number;
  };
};

function formatMoney(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

function getStoredInvoiceMeta(item: CreatorSubmission): {
  invoiceNumber: string;
  invoiceDate: string;
} {
  const createdDate = new Date(item.createdAt);
  const year = createdDate.getFullYear();
  const month = String(createdDate.getMonth() + 1).padStart(2, "0");
  const day = String(createdDate.getDate()).padStart(2, "0");
  const fallbackSerial = item.id.replace(/\D/g, "").slice(-2).padStart(2, "0") || "01";
  return {
    invoiceNumber: item.invoiceNumber || `INV-${year}${month}${day}-${fallbackSerial}`,
    invoiceDate: item.invoiceDate || `${year}-${month}-${day}`,
  };
}

export default function AdminPage() {
  const [code, setCode] = useState("");
  const [staffId, setStaffId] = useState("finance");
  const [authed, setAuthed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<AdminResponse | null>(null);
  const [preparingInvoiceId, setPreparingInvoiceId] = useState("");
  const [invoicePreview, setInvoicePreview] = useState<{
    submissionId: string;
    url: string;
    fileName: string;
    invoiceNumber: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (invoicePreview?.url) {
        URL.revokeObjectURL(invoicePreview.url);
      }
    };
  }, [invoicePreview]);

  const fetchData = async (adminCode: string): Promise<boolean> => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/submissions", {
        headers: { "x-admin-code": adminCode, "x-staff-id": staffId },
        cache: "no-store",
      });
      if (response.status === 401) {
        setAuthed(false);
        setData(null);
        setInvoicePreview(null);
        setError("Verification code is incorrect.");
        return false;
      }
      if (!response.ok) {
        throw new Error("Failed to load dashboard");
      }
      const payload = (await response.json()) as AdminResponse;
      setData(payload);
      return true;
    } catch {
      setError("Failed to load admin data.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const unlock = async () => {
    const authorized = await fetchData(code);
    setAuthed(authorized);
  };

  const updateStatus = async (id: string, status: InvoiceStatus) => {
    if (!authed) return;
    if (status === "declined" && !window.confirm("Decline this invoice?")) {
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/submissions/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-admin-code": code,
          "x-staff-id": staffId,
        },
        body: JSON.stringify({ status }),
      });
      const result = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        if (response.status === 401) {
          setAuthed(false);
          setData(null);
          setCode("");
          setInvoicePreview(null);
        }
        throw new Error(result?.error || "Update failed");
      }
      await fetchData(code);
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Failed to update invoice status.",
      );
      setLoading(false);
    }
  };

  const viewInvoice = async (item: CreatorSubmission) => {
    setPreparingInvoiceId(item.id);
    setError("");
    try {
      const meta = getStoredInvoiceMeta(item);
      const blob = await createInvoicePdfBlob({
        invoiceNumber: meta.invoiceNumber,
        invoiceDate: meta.invoiceDate,
        fullName: item.fullName,
        creatorEmail: item.creatorEmail,
        bankName: item.bankName,
        bankCountry: item.bankCountry,
        routingNumber: item.routingNumber,
        bankCode: item.bankCode,
        transitNumberBsbCode: item.transitNumberBsbCode,
        swiftCode: item.swiftCode,
        accountNumber: item.accountNumber,
        legalCountry: item.legalCountry,
        addressLine1: item.addressLine1,
        addressLine2: item.addressLine2,
        city: item.city,
        state: item.state,
        postalCode: item.postalCode,
        videos: item.videos.map((video) => ({
          platform: video.platform,
          amount: video.amount,
        })),
      });
      const nextUrl = URL.createObjectURL(blob);
      setInvoicePreview((previous) => {
        if (previous?.url) {
          URL.revokeObjectURL(previous.url);
        }
        return {
          submissionId: item.id,
          url: nextUrl,
          fileName: getInvoiceFileName(item.fullName, meta.invoiceNumber),
          invoiceNumber: meta.invoiceNumber,
        };
      });
      window.requestAnimationFrame(() => {
        document.getElementById("admin-invoice-preview")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    } catch {
      setError("Failed to prepare invoice PDF.");
    } finally {
      setPreparingInvoiceId("");
    }
  };

  const groups = useMemo(() => {
    const submissions = data?.submissions ?? [];
    return {
      pending: submissions.filter((item) => item.invoiceStatus === "pending"),
      approved: submissions.filter((item) => item.invoiceStatus === "approved"),
      declined: submissions.filter((item) => item.invoiceStatus === "declined"),
      paid: submissions.filter((item) => item.invoiceStatus === "paid"),
    };
  }, [data]);

  if (!authed) {
    return (
      <main className="landing-wrapper">
        <section className="admin-gate">
          <h1 className="portal-title">FureverTeam Dashboard Access</h1>
          <p className="landing-subtitle">Enter verification code to continue.</p>
          <label>
            Staff account
            <select value={staffId} onChange={(event) => { setStaffId(event.target.value); setCode(""); }}>
              <option value="finance">Finance</option>
              <option value="free">Free - Invoice Reviewer</option>
            </select>
          </label>
          <input
            type="password"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Verification code"
          />
          <button type="button" onClick={() => void unlock()}>
            Enter Dashboard
          </button>
          {error && <p className="error-text">{error}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="admin-wrapper">
      <header className="admin-header">
        <h1 className="portal-title">FureverTeam Finance Dashboard</h1>
        <p>Signed in as {data?.staff.id} ({data?.staff.role})</p>
        <div className="actions">
          <button type="button" onClick={() => { setCode(""); setData(null); setAuthed(false); setInvoicePreview(null); }}>Sign out</button>
          <Link href="/" className="secondary-btn">
            Check creator page
          </Link>
          <button type="button" className="admin-primary-btn" onClick={() => void fetchData(code)}>
            Refresh
          </button>
        </div>
      </header>

      <section className="admin-metric-grid">
        <article className="metric-card">
          <h3>Total Spend (Paid)</h3>
          <p>{formatMoney(data?.metrics.paidTotal ?? 0)}</p>
        </article>
        <article className="metric-card">
          <h3>Pending Payment</h3>
          <p>{formatMoney(data?.metrics.pendingPaymentTotal ?? 0)}</p>
        </article>
      </section>

      {error && <p className="error-text">{error}</p>}
      {loading && <p className="helper-text">Syncing...</p>}

      {invoicePreview && (
        <section id="admin-invoice-preview" className="admin-section admin-invoice-preview">
          <div className="submission-top">
            <div>
              <strong>Invoice Preview</strong> <span>({invoicePreview.invoiceNumber})</span>
            </div>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setInvoicePreview(null)}
            >
              Close Preview
            </button>
          </div>
          <iframe
            className="pdf-preview-frame"
            src={invoicePreview.url}
            title={`Invoice ${invoicePreview.invoiceNumber}`}
          />
          <div className="actions">
            <a className="admin-primary-btn" href={invoicePreview.url} download={invoicePreview.fileName}>
              Download PDF
            </a>
          </div>
        </section>
      )}

      <section className="admin-section">
        <h2>Pending Approval Invoices</h2>
        {groups.pending.length === 0 ? (
          <p className="helper-text">No pending invoices.</p>
        ) : (
          groups.pending.map((item) => (
            <article key={item.id} className="submission-card">
              <div className="submission-top">
                <div>
                  <strong>{item.fullName}</strong> <span>({item.creatorEmail})</span>
                </div>
                <div>{formatMoney(item.invoiceTotal)}</div>
              </div>
              <ul className="video-list">
                {item.videos.map((video) => (
                  <li key={video.id}>
                    <span>{video.platform}</span>
                    <span>{video.campaignTag || "-"}</span>
                    <span>{formatMoney(video.amount)}</span>
                    <span>{video.url}</span>
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => void viewInvoice(item)}
                  disabled={preparingInvoiceId === item.id}
                >
                  {preparingInvoiceId === item.id ? "Preparing Invoice..." : "View / Download Invoice"}
                </button>
                <button type="button" disabled={loading} onClick={() => void updateStatus(item.id, "approved")}>
                  Approve Invoice
                </button>
                <button
                  type="button"
                  className="danger-btn"
                  disabled={loading}
                  onClick={() => void updateStatus(item.id, "declined")}
                >
                  Decline Invoice
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      <section className="admin-section">
        <h2>Approved (Waiting Payment)</h2>
        {groups.approved.length === 0 ? (
          <p className="helper-text">No approved invoices waiting payment.</p>
        ) : (
          groups.approved.map((item) => (
            <article key={item.id} className="submission-card">
              <div className="submission-top">
                <div>
                  <strong>{item.fullName}</strong> <span>({item.creatorEmail})</span>
                </div>
                <div>{formatMoney(item.invoiceTotal)}</div>
              </div>
              <ul className="video-list">
                {item.videos.map((video) => (
                  <li key={video.id}>
                    <span>{video.platform}</span>
                    <span>{video.campaignTag || "-"}</span>
                    <span>{formatMoney(video.amount)}</span>
                    <span>{video.approved ? "Approved" : "Pending"}</span>
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => void viewInvoice(item)}
                  disabled={preparingInvoiceId === item.id}
                >
                  {preparingInvoiceId === item.id ? "Preparing Invoice..." : "View / Download Invoice"}
                </button>
                {data?.staff.role === "finance" && <button type="button" disabled={loading} onClick={() => void updateStatus(item.id, "paid")}>
                  Mark Payment Success
                </button>}
              </div>
            </article>
          ))
        )}
      </section>

      <section className="admin-section">
        <h2>Declined Invoices</h2>
        {groups.declined.length === 0 ? (
          <p className="helper-text">No declined invoices.</p>
        ) : (
          groups.declined.map((item) => (
            <article key={item.id} className="submission-card submission-card-declined">
              <div className="submission-top">
                <div>
                  <strong>{item.fullName}</strong> <span>({item.creatorEmail})</span>
                </div>
                <div>{formatMoney(item.invoiceTotal)}</div>
              </div>
              <ul className="video-list">
                {item.videos.map((video) => (
                  <li key={video.id}>
                    <span>{video.platform}</span>
                    <span>{video.campaignTag || "-"}</span>
                    <span>{formatMoney(video.amount)}</span>
                    <span>Declined</span>
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => void viewInvoice(item)}
                  disabled={preparingInvoiceId === item.id}
                >
                  {preparingInvoiceId === item.id ? "Preparing Invoice..." : "View / Download Invoice"}
                </button>
                <p className="helper-text">Review is final for this invoice ID. Corrections require a new invoice.</p>
              </div>
            </article>
          ))
        )}
      </section>

      <section className="admin-section">
        <h2>Paid Invoices</h2>
        {groups.paid.length === 0 ? (
          <p className="helper-text">No paid invoices yet.</p>
        ) : (
          groups.paid.map((item) => (
            <article key={item.id} className="submission-card">
              <div className="submission-top">
                <div>
                  <strong>{item.fullName}</strong> <span>({item.creatorEmail})</span>
                </div>
                <div>{formatMoney(item.invoiceTotal)}</div>
              </div>
              <ul className="video-list">
                {item.videos.map((video) => (
                  <li key={video.id}>
                    <span>{video.platform}</span>
                    <span>{video.campaignTag || "-"}</span>
                    <span>{formatMoney(video.amount)}</span>
                    <span>Paid</span>
                  </li>
                ))}
              </ul>
              <div className="actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => void viewInvoice(item)}
                  disabled={preparingInvoiceId === item.id}
                >
                  {preparingInvoiceId === item.id ? "Preparing Invoice..." : "View / Download Invoice"}
                </button>
              </div>
            </article>
          ))
        )}
      </section>
      <section className="admin-section">
        <h2>Invoice Review History</h2>
        {(data?.reviews ?? []).map((review) => (
          <p key={`${review.invoice_id}-${review.started_at}`}>
            {review.invoice_id} · {review.reviewer_id} · {review.decision} · {review.state} · {new Date(review.completed_at || review.started_at).toLocaleString()}
          </p>
        ))}
      </section>
    </main>
  );
}
