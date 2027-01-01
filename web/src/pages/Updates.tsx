import { Link } from "react-router";
import { Notice } from "../components/Notice.tsx";
import { formatDateTime, relativeTime } from "../lib/format.ts";
import { CHAINS } from "../lib/config.ts";
import { jobPath } from "../lib/jobs.ts";
import type { Due } from "../lib/updates.ts";
import { useUpdates } from "../updates/context.ts";
import { useClock, useWallet } from "../wallet/context.ts";

function Dues({ dues, now }: { dues: Due[]; now: number }) {
  if (dues.length === 0) return null;
  return (
    <dl className="update__dues">
      {dues.map((d) => (
        <div key={d.label}>
          <dt>{d.label}</dt>
          <dd>
            <time dateTime={new Date(d.at * 1000).toISOString()}>
              {formatDateTime(d.at)} ({relativeTime(d.at, now)})
            </time>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Updates() {
  const w = useWallet();
  const u = useUpdates();
  const nowOn = useClock(30_000);

  return (
    <>
      <section className="hero hero--compact" aria-labelledby="updates-title">
        <p className="label">Your jobs</p>
        <h1 id="updates-title">Updates</h1>
        <p className="lead">
          What changed on the jobs you posted or work on, and what needs you next. This is worked out in your browser
          from the {CHAINS.length > 1 ? "contracts" : "contract"}. Nothing about you is stored anywhere else.
        </p>
      </section>

      {!w.account ? (
        <div className="empty">
          <p>Connect a wallet to see updates on your jobs.</p>
        </div>
      ) : u.loading ? (
        <p className="muted" role="status">
          Reading your jobs…
        </p>
      ) : (
        <>
          {u.error && (
            <Notice tone="error" live>
              <p>Could not read your jobs: {u.error}</p>
            </Notice>
          )}

          <section aria-labelledby="attention-title" className="updates-section">
            <h2 id="attention-title" className="section-title">
              Needs your attention {u.attention.length > 0 && <span className="count">{u.attention.length}</span>}
            </h2>
            {u.attention.length === 0 ? (
              <p className="muted">Nothing to do right now.</p>
            ) : (
              <ul className="update-list">
                {u.attention.map((a) => (
                  <li key={`${a.chain}-${a.jobId}-${a.text}`} className="card update" data-urgent={a.urgent || undefined}>
                    <Link to={jobPath(a.chain, a.jobId)} className="update__text">
                      {a.text}
                    </Link>
                    <Dues dues={a.dues} now={nowOn(a.chain)} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="changes-title" className="updates-section">
            <div className="updates-section__head">
              <h2 id="changes-title" className="section-title">
                Changes since you last looked {u.updates.length > 0 && <span className="count">{u.updates.length}</span>}
              </h2>
              {u.updates.length > 0 && (
                <button type="button" className="btn btn--secondary" onClick={u.markAllRead}>
                  Mark all as read
                </button>
              )}
            </div>
            {u.updates.length === 0 ? (
              <p className="muted">No changes. Opening a job marks its changes as read.</p>
            ) : (
              <ul className="update-list" aria-live="polite">
                {u.updates.map((x) => (
                  <li key={x.key} className="card update">
                    <Link to={jobPath(x.chain, x.jobId)} className="update__text">
                      {x.text}
                    </Link>
                    <Dues dues={x.dues} now={nowOn(x.chain)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <section aria-labelledby="notify-title" className="updates-section">
        <h2 id="notify-title" className="section-title">
          Browser notifications
        </h2>
        {u.notify.permission === "unsupported" ? (
          <p className="muted">This browser does not support notifications.</p>
        ) : (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={u.notify.on}
                disabled={u.notify.permission === "denied"}
                onChange={(e) => void u.setNotify(e.target.checked)}
                aria-describedby="notify-hint"
              />
              <span>Notify me when one of my jobs changes</span>
            </label>
            <p id="notify-hint" className="hint">
              {u.notify.permission === "denied"
                ? "Notifications are blocked for this site. Allow them in your browser's site settings, then try again."
                : "Works while a sqrJOBS tab is open, even in the background: the page checks your jobs every minute. Nothing is sent when every tab is closed."}
            </p>
          </>
        )}
      </section>
    </>
  );
}
