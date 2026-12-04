import React, { useEffect, useRef, useState } from "react";
import { catalog, categories, categoryLabels } from "./copy";

const tabs = ["cases", "reports", "priorities", "states", "appeals", "audit"];
const usable = (value) => (typeof value === "string" && value ? value : "—");
export default function AdminApp({
  client,
  configurationError = false,
  onLocalOperator,
}) {
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem("ezone.admin.language") === "vi" ? "vi" : "en"; } catch { return "en"; }
  }),
    [auth, setAuth] = useState(() => client?.snapshot() || { signedIn: false });
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [tab, setTab] = useState("cases");
  const [filter, setFilter] = useState(""),
    [appealType, setAppealType] = useState("cases");
  const [page, setPage] = useState({ items: [], nextCursor: null }),
    [selected, setSelected] = useState(null);
  const [summary, setSummary] = useState(null),
    [evidence, setEvidence] = useState({ items: [], nextCursor: null });
  const [purpose, setPurpose] = useState("");
  const [mediaPreview,setMediaPreview]=useState(null);
  useEffect(()=>()=>{if(mediaPreview?.url)URL.revokeObjectURL(mediaPreview.url);},[mediaPreview]);
  useEffect(()=>{setMediaPreview(null);},[selected?.id,auth.signedIn]);
  const [languagesOpen, setLanguagesOpen] = useState(false);
  const languageTrigger = useRef(null);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [pending, setPending] = useState(null),
    [category, setCategory] = useState(categories[0]),
    [reason, setReason] = useState(""),
    [minutes, setMinutes] = useState(15);
  const [detailBusy, setDetailBusy] = useState(false),
    [detailError, setDetailError] = useState("");
  const ticket = useRef(0),
    detailTicket = useRef(0),
    authEpoch = useRef(0);
  const t = (key) => catalog[language][key] || catalog[language].error;
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem("ezone.admin.language", language); } catch { /* Language still works for this browser session. */ }
  }, [language]);
  useEffect(
    () =>
      client?.subscribe((value) => {
        authEpoch.current++;
        ticket.current++;
        detailTicket.current++;
        setAuth(value);
        setPage({ items: [], nextCursor: null });
        setSelected(null);
        setSummary(null);
        setEvidence({ items: [], nextCursor: null });
        setPending(null);
        setPassword("");
        setError("");
        setNotice("");
        setBusy(false);
        setLoading(false);
      }),
    [client]
  );
  const queue =
    tab === "appeals"
      ? appealType === "cases"
        ? "cases"
        : "account-appeals"
      : tab;
  async function load(cursor) {
    if (!auth.signedIn) return;
    const current = ++ticket.current;
    setLoading(true);
    setError("");
    try {
      const result = await client.list(queue, {
        cursor,
        status: filter || undefined,
        appealsOnly: tab === "appeals" && appealType === "cases",
      });
      if (current !== ticket.current) return;
      setPage(result);
      setSelected(null);
      setSummary(null);
      setPending(null);
      detailTicket.current++;
    } catch (failure) {
      if (current === ticket.current) setError(failure.code || "error");
    } finally {
      if (current === ticket.current) setLoading(false);
    }
  }
  useEffect(() => {
    setSelected(null);
    setEvidence({items: [], nextCursor: null});
    setSummary(null);
    setPending(null);
    if (auth.signedIn) load();
    const listVersion = ticket;
    const detailVersion = detailTicket;
    return () => {
      listVersion.current++;
      detailVersion.current++;
    };
  }, [auth.signedIn, tab, filter, appealType]); // eslint-disable-line react-hooks/exhaustive-deps
  function inspect(row) {
    ++detailTicket.current;
    setSelected(row);
    setSummary(null);
    setEvidence({ items: [], nextCursor: null });
    setPending(null);
    setReason("");
    setDetailError("");
    setDetailBusy(true);
    setNotice("");
    setPurpose("");
    setDetailBusy(false);
  }
  async function accessEvidence(additionalContext = false) {
    const current = detailTicket.current, epoch = authEpoch.current;
    setDetailBusy(true);
    setDetailError("");
    try {
      const kind = tab === "appeals" ? (appealType === "cases" ? "cases" : "account-appeals") : tab;
      const result = await client.evidence(kind, selected.id, purpose, additionalContext);
      if (current !== detailTicket.current || epoch !== authEpoch.current) return;
      setEvidence(result);
      setSummary(result.summary);
    } catch (failure) {
      if (current === detailTicket.current) setDetailError(failure.code || "error");
    } finally {
      if (current === detailTicket.current) setDetailBusy(false);
    }
  }
  function prepare(kind, extra = {}) {
    const body = { ...extra };
    if (["review", "confirmReport"].includes(kind)) body.category = category;
    if (["ban", "restrict"].includes(kind)) {
      if (reason.trim().length < 10 || reason.length > 1000) {
        setDetailError("invalid");
        return;
      }
      body.operationId = crypto.randomUUID();
      body.reason = reason.trim();
      if (kind === "restrict") {
        if (
          !Number.isInteger(Number(minutes)) ||
          Number(minutes) < 1 ||
          Number(minutes) > 60
        ) {
          setDetailError("invalid");
          return;
        }
        body.minutes = Number(minutes);
      }
    }
    setDetailError("");
    setPending({ kind, id: selected.id, body });
  }
  async function apply() {
    if (!pending || busy) return;
    const epoch = authEpoch.current,
      current = detailTicket.current;
    setBusy(true);
    setDetailError("");
    try {
      await client.decide(pending.kind, pending.id, pending.body);
      if (epoch !== authEpoch.current || current !== detailTicket.current)
        return;
      setPending(null);
      setNotice("done");
      await load();
    } catch (failure) {
      if (epoch === authEpoch.current && current === detailTicket.current)
        setDetailError(failure.code || "error");
    } finally {
      if (epoch === authEpoch.current) setBusy(false);
    }
  }
  const date = (value) =>
    value && !Number.isNaN(Date.parse(value))
      ? new Date(value).toLocaleString(language === "vi" ? "vi-VN" : "en-GB")
      : "—";
  const fields = (data) =>
    Object.entries(data).filter(
      ([key, value]) =>
        value !== null &&
        value !== undefined &&
        [
          "Status",
          "AppealStatus",
          "ConfirmedCategory",
          "Reason",
          "Description",
          "AppealReason",
          "Decision",
          "CaseKind",
          "Purpose",
          
          
          
          
          
          "SourceReportId",
          "CaseId",
          
          
          "Model",
          "Revision",
          "Policy",
          "RestrictionBasis",
        ].includes(key)
    );
  function metadata(data) {
    return (
      <dl className="metadata">
        {fields(data).map(([key, value]) => (
          <React.Fragment key={key}>
            <dt>{key}</dt>
            <dd>{String(value)}</dd>
          </React.Fragment>
        ))}
      </dl>
    );
  }
  const current = { ...selected?.data, ...evidence.data };
  return (
    <div className="admin-app">
      <header className="topbar">
        <a className="brand" href="/admin.html">
          EZone <span>Moderation</span>
        </a>
        <div className="top-actions">
          <div className="language-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setLanguagesOpen(false); }} onKeyDown={event => { if (event.key === "Escape") { setLanguagesOpen(false); languageTrigger.current?.focus(); } }}>
            <button ref={languageTrigger} className="language-trigger" aria-label={t("languageTitle")} aria-expanded={languagesOpen} onClick={() => setLanguagesOpen(value => !value)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/></svg>
            </button>
            {languagesOpen ? <div className="language-options" role="group" aria-label={t("languageTitle")}>
              {["vi", "en"].map(code => <button key={code} aria-pressed={language === code} onClick={() => { setLanguage(code); setLanguagesOpen(false); languageTrigger.current?.focus(); }}>{code === "vi" ? "VI — Tiếng Việt" : "EN — English"}</button>)}
            </div> : null}
          </div>
          {auth.signedIn ? (
            <button onClick={() => client.logout()}>{t("signOut")}</button>
          ) : null}
        </div>
      </header>
      {!auth.signedIn ? (
        <main className="login">
          <h1>{t("login")}</h1>
          <p>{t("access")}</p>
          {onLocalOperator ? (
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const fixture = await onLocalOperator();
                  setEmail(fixture.email);
                  setPassword(fixture.password);
                } catch {
                  setError("unavailable");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("localOperator")}
            </button>
          ) : null}
          {configurationError ? (
            <p role="alert">{t("configuration")}</p>
          ) : (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                setBusy(true);
                setError("");
                const secret = password;
                setPassword("");
                try {
                  await client.login(email.trim(), secret);
                } catch (failure) {
                  setError(failure.code || "error");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                {t("email")}
                <input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  disabled={busy}
                />
              </label>
              <label>
                {t("password")}
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  disabled={busy}
                />
              </label>
              <button className="primary" disabled={busy}>
                {busy ? t("loading") : t("signIn")}
              </button>
            </form>
          )}
          {error ? <p role="alert">{t(error)}</p> : null}
        </main>
      ) : (
        <div className="workspace">
          <nav aria-label={t("title")}>
            {tabs.filter(name => name !== "audit" || auth.canEnforce).map((name) => (
              <button
                key={name}
                aria-current={tab === name ? "page" : undefined}
                onClick={() => {
                  if (!busy) {
                    setFilter("");
                    setTab(name);
                  }
                }}
                disabled={busy}
              >
                {t(name)}
              </button>
            ))}
            <p>{t("notice")}</p>
            {!auth.canEnforce ? <p>{t("readOnly")}</p> : null}
          </nav>
          <main>
            <div className="page-heading">
              <div>
                <h1>{t(tab)}</h1>
                <p>
                  {tab === "priorities"
                    ? t("priorityRule")
                    : tab === "states"
                    ? t("expiredState")
                    : t("subtitle")}
                </p>
              </div>
              <button onClick={() => load()} disabled={loading || busy}>
                {t("refresh")}
              </button>
            </div>
            <div className="toolbar">
              {["cases", "reports"].includes(tab) ? (
                <label>
                  {t("status")}
                  <select
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    disabled={busy}
                  >
                    <option value="">{t("all")}</option>
                    {(tab === "cases"
                      ? ["PendingReview", "Confirmed", "Dismissed"]
                      : ["Pending", "Credible", "Dismissed"]
                    ).map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {tab === "appeals" ? (
                <label>
                  {t("appeals")}
                  <select
                    value={appealType}
                    onChange={(event) => setAppealType(event.target.value)}
                    disabled={busy}
                  >
                    <option value="cases">{t("caseAppeals")}</option>
                    <option value="accounts">{t("accountAppeals")}</option>
                  </select>
                </label>
              ) : null}
              <span>
                {page.items.length} {t("results")}
              </span>
            </div>
            {error ? (
              <p className="feedback error" role="alert">
                {t(error)}
              </p>
            ) : null}
            {notice ? (
              <p className="feedback" role="status">
                {t(notice)}
              </p>
            ) : null}
            <div className="review-layout">
              <section
                aria-busy={loading}
                aria-label={t(tab)}
                className="records"
              >
                {loading ? (
                  <div className="skeleton" role="status">
                    {t("loading")}
                  </div>
                ) : !page.items.length ? (
                  <p className="empty">{t("empty")}</p>
                ) : (
                  <ul>
                    {page.items.map((row) => (
                      <li key={row.id}>
                        <button
                          className="record"
                          aria-pressed={selected?.id === row.id}
                          disabled={busy}
                          onClick={() => inspect(row)}
                        >
                          <span className="record-line">
                            <strong>
                              {usable(
                                row.data.Status ||
                                  row.data.AppealStatus ||
                                  row.data.Priority ||
                                  row.data.Decision ||
                                  (tab === "states" && t("summary"))
                              )}
                            </strong>
                            <span className="badge">
                              {row.data.AppealStatus ||
                                row.data.RestrictionBasis ||
                                row.data.ReportType ||
                                ""}
                            </span>
                          </span>
                          <span className="record-preview">
                            {row.data.Content ||
                              row.data.Reason ||
                              row.data.CaseId ||
                              row.id}
                          </span>
                          <span className="record-meta">
                            {date(
                              row.data.CreatedAt ||
                                row.data.At ||
                                row.data.UpdatedAt
                            )}
                          </span>
                          <code>{row.id}</code>
                          {row.data.CredibleDistinctCount !== undefined ? (
                            <span>
                              {t("count")}: {row.data.CredibleDistinctCount}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {page.nextCursor ? (
                  <button
                    disabled={busy || loading}
                    onClick={() => load(page.nextCursor)}
                  >
                    {t("more")}
                  </button>
                ) : null}
              </section>
              <section
                className="detail"
                aria-label={t("noSelection")}
                aria-busy={detailBusy}
              >
                {!selected ? (
                  <div className="empty">
                    <h2>{t("noSelection")}</h2>
                    <p>{t("select")}</p>
                  </div>
                ) : (
                  <>
                    <h2>{t("context")}</h2>
                    <code className="reference">{selected.id}</code>
                    {metadata(current)}
                    {["cases", "reports", "appeals"].includes(tab) ? <section className="evidence-access">
                      <p>{t("privacyNotice")}</p>
                      <label>{t("accessPurpose")}<textarea maxLength={500} value={purpose} onChange={event => setPurpose(event.target.value)} /></label>
                      <button disabled={detailBusy || purpose.trim().length < 10} onClick={() => accessEvidence()}>{t("accessEvidence")}</button>
                      {tab === "reports" && auth.canEnforce ? <button disabled={detailBusy || purpose.trim().length < 10} onClick={() => accessEvidence(true)}>{t("accessContext")}</button> : null}
                    </section> : null}
                    {current.Content ? (
                      <>
                        <h3>{t("content")}</h3>
                        <blockquote>{current.Content}</blockquote>
                      </>
                    ) : null}
                    {current.ContentNotDelivered ? <p>{t("notDelivered")}</p> : null}
                    {current.CorrectionAction ? <section className="policy"><h3>{t("correction")}</h3><p>{t("correctionGuidance")}</p><p>{current.CorrectionAction} — {date(current.CorrectedAt)}</p><p>{Math.round(current.CorrectionDelaySeconds || 0)} {t("secondsAfter")}</p></section> : null}
                    {current.Scores ? (
                      <section>
                        <h3>{t("model")}</h3>
                        <dl className="scores">
                          {Object.entries(current.Scores).map(
                            ([label, score]) => (
                              <React.Fragment key={label}>
                                <dt>{label}</dt>
                                <dd>
                                  {Number.isFinite(score)
                                    ? score.toFixed(3)
                                    : "—"}
                                </dd>
                              </React.Fragment>
                            )
                          )}
                        </dl>
                      </section>
                    ) : null}
                    {summary ? (
                      <section className="policy">
                        <h3>{t("summary")}</h3>
                        <p>
                          <strong>
                            {summary.isBanned ? t("banned") : t("notBanned")}
                          </strong>
                        </p>
                        <p>
                          {summary.chatRestricted
                            ? t("active")
                            : summary.state?.RestrictedUntil
                            ? t("expired")
                            : t("unrestricted")}
                        </p>
                        <p>
                          {t("warning")}: {summary.state?.ConfirmedCount || 0}
                        </p>
                        <p>
                          {t("restrictionStatus")}:{" "}
                          {date(summary.state?.RestrictedUntil)}
                        </p>

                      </section>
                    ) : null}
                    {tab === "reports" ? (
                      <section>
                        <h3>{t("evidence")}</h3>
                        {!evidence.items.length ? (
                          <p>{t("noEvidence")}</p>
                        ) : (
                          evidence.items.map((item) => (
                            <article className="evidence" key={item.id}>
                              <blockquote>{item.data.Content}</blockquote>
                              {["Image","Video"].includes(item.data.Kind) && item.id===current.ReportedMessageId ? <button disabled={detailBusy||purpose.trim().length<10} onClick={async()=>{const selectedId=selected.id;const epoch=detailTicket.current;setDetailBusy(true);try{const file=await client.mediaEvidence(selectedId,item.id,purpose);if(client.snapshot().signedIn&&epoch===detailTicket.current)setMediaPreview({url:URL.createObjectURL(file),kind:file.type,id:selectedId});}catch{setDetailError("unavailable");}finally{setDetailBusy(false);}}}>{t("openMediaEvidence")}</button>:null}
                              <small>{date(item.data.CreatedAt)}</small>
                              <code>{item.id}</code>
                            </article>
                          ))
                        )}

                      </section>
                    ) : null}
                    {mediaPreview && auth.signedIn && selected?.id===mediaPreview.id ? <section>{mediaPreview.kind==="image/png"?<img src={mediaPreview.url} alt={t("mediaEvidence")} style={{maxWidth:"100%",maxHeight:480}}/>:<video src={mediaPreview.url} controls style={{maxWidth:"100%",maxHeight:480}}/>}<button onClick={()=>setMediaPreview(null)}>{t("closeMediaEvidence")}</button></section>:null}
                    {detailError ? (
                      <p className="feedback error" role="alert">
                        {t(detailError)}
                      </p>
                    ) : null}
                    {detailBusy ? <p role="status">{t("loading")}</p> : null}
                    <div className="decisions">
                      {!detailBusy &&
                      !detailError &&
                      tab === "cases" &&
                      current.Status === "PendingReview" ? (
                        <>
                          <label>
                            {t("category")}
                            <select
                              value={category}
                              onChange={(event) =>
                                setCategory(event.target.value)
                              }
                              disabled={busy}
                            >
                              {categories.map((value, index) => (
                                <option key={value} value={value}>
                                  {categoryLabels[language][index]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <div className="action-row">
                            <button
                              className="primary"
                              disabled={busy}
                              onClick={() =>
                                prepare("review", { confirmed: true })
                              }
                            >
                              {t("confirm")}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() =>
                                prepare("review", { confirmed: false })
                              }
                            >
                              {t("dismiss")}
                            </button>
                          </div>
                        </>
                      ) : null}
                      {tab === "reports" && current.Status === "Pending" ? (
                        <div className="action-row">
                          <button
                            disabled={busy || detailBusy}
                            onClick={() =>
                              prepare("report", { credible: true })
                            }
                          >
                            {t("credible")}
                          </button>
                          <button
                            disabled={busy || detailBusy}
                            onClick={() =>
                              prepare("report", { credible: false })
                            }
                          >
                            {t("dismissReport")}
                          </button>
                        </div>
                      ) : null}
                      {tab === "reports" && current.Status === "Credible" ? (
                        <>
                          <label>
                            {t("category")}
                            <select
                              value={category}
                              onChange={(event) =>
                                setCategory(event.target.value)
                              }
                            >
                              {categories.map((value, index) => (
                                <option key={value} value={value}>
                                  {categoryLabels[language][index]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            disabled={busy || detailBusy}
                            onClick={() =>
                              prepare("confirmReport", { confirmed: true })
                            }
                          >
                            {t("confirmReport")}
                          </button>
                        </>
                      ) : null}
                      {(current.AppealStatus === "Pending" &&
                        tab !== "audit") ||
                      (tab === "appeals" &&
                        appealType === "accounts" &&
                        current.Status === "Pending") ? (
                        <div className="action-row">
                          <button
                            disabled={
                              busy ||
                              detailBusy ||
                                (tab === "appeals" && appealType === "accounts" && !auth.canEnforce)
                            }
                            onClick={() =>
                              prepare(
                                appealType === "accounts" && tab === "appeals"
                                  ? "accountAppeal"
                                  : "appeal",
                                { approved: true }
                              )
                            }
                          >
                            {t("approve")}
                          </button>
                          <button
                            disabled={
                              busy ||
                              detailBusy ||
                                (tab === "appeals" && appealType === "accounts" && !auth.canEnforce)
                            }
                            onClick={() =>
                              prepare(
                                appealType === "accounts" && tab === "appeals"
                                  ? "accountAppeal"
                                  : "appeal",
                                { approved: false }
                              )
                            }
                          >
                            {t("deny")}
                          </button>
                        </div>
                      ) : null}
                      {auth.canEnforce &&
                      ["cases", "appeals"].includes(tab) &&
                      current.Status === "Confirmed" &&
                      summary &&
                      !summary.isBanned ? (
                        <>
                          <label>
                            {t("reason")}
                            <textarea
                              rows="3"
                              maxLength="1000"
                              value={reason}
                              onChange={(event) =>
                                setReason(event.target.value)
                              }
                              disabled={busy}
                            />
                          </label>
                          <label>
                            {t("minutes")}
                            <input
                              type="number"
                              min="1"
                              max="60"
                              value={minutes}
                              onChange={(event) =>
                                setMinutes(event.target.value)
                              }
                              disabled={busy}
                            />
                          </label>
                          <div className="action-row">
                            <button
                              disabled={busy || detailBusy}
                              onClick={() => prepare("restrict")}
                            >
                              {t("restrict")}
                            </button>
                            <button
                              className="danger"
                              disabled={busy || detailBusy}
                              onClick={() => prepare("ban")}
                            >
                              {t("ban")}
                            </button>
                          </div>
                        </>
                      ) : null}
                      {pending ? (
                        <section
                          className="confirmation"
                          aria-label={t("prepare")}
                        >
                          <h3>
                            {t(
                              pending.kind === "review"
                                ? pending.body.confirmed
                                  ? "confirm"
                                  : "dismiss"
                                : pending.kind === "report"
                                ? pending.body.credible
                                  ? "credible"
                                  : "dismissReport"
                                : pending.kind === "confirmReport"
                                ? "confirmReport"
                                : pending.kind === "ban"
                                ? "ban"
                                : pending.kind === "restrict"
                                ? "restrict"
                                : pending.body.approved
                                ? "approve"
                                : "deny"
                            )}
                          </h3>
                          <code>{pending.id}</code>
                          {pending.body.category ? (
                            <p>
                              {t("category")}:{" "}
                              {
                                categoryLabels[language][
                                  categories.indexOf(pending.body.category)
                                ]
                              }
                            </p>
                          ) : null}
                          {pending.body.minutes ? (
                            <p>
                              {t("minutes")}: {pending.body.minutes}
                            </p>
                          ) : null}
                          <p>{t("confirmPrompt")}</p><p>{t("correctionGuidance")}</p>
                          {pending.kind === "review" && pending.body.confirmed && current.CorrectionContextVersion ? <label><input type="checkbox" checked={pending.body.correctionVersion === current.CorrectionContextVersion} onChange={event=>setPending({...pending,body:{...pending.body,correctionVersion:event.target.checked?current.CorrectionContextVersion:null}})}/>{t("considerCorrection")}</label> : null}
                          <p>
                            {t(
                              pending.kind === "ban"
                                ? "banPrompt"
                                : pending.kind === "restrict"
                                ? "restrictPrompt"
                                : "reviewPrompt"
                            )}
                          </p>
                          {pending.body.reason ? (
                            <blockquote>{pending.body.reason}</blockquote>
                          ) : null}
                          <div className="action-row">
                            <button
                              className={
                                pending.kind === "ban" ? "danger" : "primary"
                              }
                              disabled={busy || (pending.kind === "review" && pending.body.confirmed && !!current.CorrectionContextVersion && pending.body.correctionVersion !== current.CorrectionContextVersion)}
                              onClick={apply}
                            >
                              {busy ? t("loading") : t("apply")}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => setPending(null)}
                            >
                              {t("cancel")}
                            </button>
                          </div>
                        </section>
                      ) : null}
                    </div>
                  </>
                )}
              </section>
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
