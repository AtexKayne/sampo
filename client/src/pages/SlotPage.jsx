import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, logout } from "../api/client.js";
import { OfflineBanner } from "../offline/OfflineBanner.jsx";
import { readSlot } from "../offline/store.js";
import { FloatField } from "../components/FloatField.jsx";
import { RequestStatus } from "../components/RequestStatus.jsx";
import { Sheet } from "../components/Sheet.jsx";
import { Shell } from "../components/Shell.jsx";
import { useSession } from "../session/SessionProvider.jsx";
import { formatDayTitle, formatSlotTime } from "../time/zone.js";
import styles from "./user.module.scss";

function invalidate(queryClient, id) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["slot", id] }),
    queryClient.invalidateQueries({ queryKey: ["slots"] }),
    queryClient.invalidateQueries({ queryKey: ["requests"] }),
    queryClient.invalidateQueries({ queryKey: ["free", id] }),
    queryClient.invalidateQueries({ queryKey: ["windows"] }),
  ]);
}

export function SlotPanel({ id, onClose }) {
  const session = useSession();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const slotQuery = useQuery({
    queryKey: ["slot", id],
    queryFn: async () => {
      try {
        return await api(`/api/slots/${id}`);
      } catch (error) {
        const cached = session.user?.id ? readSlot(session.user.id, id) : null;
        if (error.code === "NETWORK" && cached) return { ...cached, offline: true };
        throw error;
      }
    },
    enabled: session.status === "ready" && Boolean(session.user),
    networkMode: "always",
  });
  const freeQuery = useQuery({
    queryKey: ["free", id],
    queryFn: () => api(`/api/slots/${id}/free`),
    enabled: session.status === "ready"
      && session.user?.appRole !== "admin"
      && !session.offline
      && slotQuery.isSuccess
      && !slotQuery.data?.offline
      && !slotQuery.data?.myPair,
  });

  const run = useMutation({
    mutationFn: ({ path, method, body }) => api(path, { method, body }),
    onSuccess: async () => {
      setError("");
      await invalidate(queryClient, id);
    },
    onError: (reason) => setError(reason.message),
  });

  const [confirming, setConfirming] = useState(false);
  const dancer = session.user?.appRole !== "admin";
  const slot = slotQuery.data;
  const requests = visibleRequests(slot?.requests);
  const started = slot ? new Date(slot.startsAt).getTime() <= Date.now() : false;
  const ended = slot ? new Date(slot.endsAt).getTime() <= Date.now() : false;
  const open = slot?.status === "open" && !started;
  const pastAdmin = Boolean(onClose) && !dancer && ended;
  const attendeeGroups = attendanceGroups(slot?.attendees);

  useEffect(() => {
    if (!confirming) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !run.isPending) setConfirming(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [confirming, run.isPending]);

  async function confirmChoice() {
    try {
      await run.mutateAsync({
        path: `/api/slots/${id}/attendance`,
        method: "POST",
        body: { withPartner: false },
      });
      setConfirming(false);
    } catch {
      // The request error stays in the confirmation dialog.
    }
  }

  const compact = Boolean(onClose);
  const pairAssigned = Boolean(slot?.myPair);
  const freePeople = freeQuery.data?.users ?? [];
  const nobodyToInvite = compact && open && !pairAssigned && freeQuery.isSuccess && freePeople.length === 0;
  const offlineView = Boolean(session.offline || slot?.offline);
  const canWrite = dancer && !offlineView;
  const showActions = canWrite && (
    Boolean(error)
    || (open && !slot?.myAttendance)
    || (slot?.myAttendance && !pairAssigned && !started)
    || (slot?.myAttendance && started)
  );
  const requestItems = requests.map((item) => {
    const actions = canWrite ? (
      <>
        {item.direction === "incoming" && item.status === "pending" ? (
          compact ? (
            <>
              <button className={styles.primary} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/accept`, method: "POST" })}>
                Принять
              </button>
              <button className={styles.button} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/decline`, method: "POST" })}>
                Отказать
              </button>
            </>
          ) : (
            <div className={styles.row}>
              <button className={styles.primary} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/accept`, method: "POST" })}>
                Принять
              </button>
              <button className={styles.button} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/decline`, method: "POST" })}>
                Отказать
              </button>
            </div>
          )
        ) : null}
        {compact && item.direction === "outgoing" && item.status === "pending" ? (
          <button className={styles.button} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/cancel`, method: "POST" })}>
            Отозвать
          </button>
        ) : null}
        {item.status === "accepted" && slot.myPair && !started && item.otherId === slot.myPair.partnerId ? (
          <button className={styles.button} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/pairs/${slot.myPair.id}/cancel`, method: "POST" })}>
            <span className={styles.inviteLabelFull}>Отменить пару</span>
            <span className={styles.inviteLabelShort}>Отменить</span>
          </button>
        ) : null}
      </>
    ) : null;
    if (compact) {
      return (
        <li className={styles.person} key={item.id}>
          <span className={styles.requestMain}>
            <RequestStatus status={item.status} />
            <span>
              {item.direction === "incoming" ? "Вам" : "Вы"}:{" "}
              <Link className={styles.personLink} to={`/dancers/${item.otherId}`}>
                {item.otherName}
              </Link>
            </span>
          </span>
          <span className={styles.row}>{actions}</span>
        </li>
      );
    }
    return (
      <li className={[styles.requestCard, item.status === "pending" ? styles.requestWait : "", item.status === "accepted" ? styles.requestOk : ""].filter(Boolean).join(" ")} key={item.id}>
        <div className={styles.requestBody}>
          <RequestStatus status={item.status} labeled />
          <div className={styles.requestCopy}>
            <Link className={styles.requestName} to={`/dancers/${item.otherId}`}>
              {item.otherName}
            </Link>
            <p className={styles.requestWhen}>{item.direction === "incoming" ? "Приглашение вам" : "Вы пригласили"}</p>
          </div>
          {canWrite && item.direction === "outgoing" && item.status === "pending" ? (
            <button className={`${styles.button} ${styles.requestAside}`} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/cancel`, method: "POST" })}>
              Отозвать
            </button>
          ) : null}
          {canWrite && item.direction === "incoming" && item.status === "pending" ? (
            <div className={styles.requestAside}>
              <button className={styles.primary} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/accept`, method: "POST" })}>
                Принять
              </button>
              <button className={styles.button} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/requests/${item.id}/decline`, method: "POST" })}>
                Отказать
              </button>
            </div>
          ) : null}
        </div>
        {item.status === "accepted" && slot.myPair && !started && item.otherId === slot.myPair.partnerId ? (
          <div className={styles.requestActions}>{actions}</div>
        ) : null}
      </li>
    );
  });
  const requestsSection = dancer && slot && compact && nobodyToInvite && !requests.length ? (
    <p className={styles.hint}>К сожалению на данный слот позвать больше некого</p>
  ) : dancer && slot && requests.length ? (
    <section className={[compact ? styles.section : styles.inbox, compact ? styles.slotRequests : "", compact && pairAssigned ? styles.slotPairSection : ""].filter(Boolean).join(" ")}>
      <h2 className={compact ? styles.lead : styles.slotSectionTitle}>
        {compact && pairAssigned ? "Пара назначена" : "Запросы"}
        {!compact ? <span className={styles.inboxMark}>{requests.length}</span> : null}
      </h2>
      <ul className={compact ? styles.list : styles.requestList}>{requestItems}</ul>
    </section>
  ) : null;
  const invitePicker = (
    <InvitePicker
      people={freePeople}
      pending={run.isPending}
      blocked={Boolean(slot?.inviteBlocked)}
      locked={Boolean(slot?.myAttendance || slot?.myPair)}
      compact={compact}
      onInvite={(userId) => run.mutateAsync({ path: `/api/slots/${id}/requests`, method: "POST", body: { toUserId: userId } })}
    />
  );
  const inviteSection = canWrite && slot && open && !(compact && slot.myPair) && !nobodyToInvite ? (
    <section className={compact ? styles.section : styles.inbox}>
      <h2 className={compact ? styles.lead : styles.slotSectionTitle}>Можно пригласить</h2>
      {compact ? (
        <>
          {slot.inviteBlocked ? (
            <p className={[styles.hint, slot.inviteBlocked === "У вас уже есть пара на это время" ? styles.invitePairHint : ""].filter(Boolean).join(" ")}>
              {slot.inviteBlocked}
            </p>
          ) : null}
          {freeQuery.isLoading ? <p className={styles.hint}>Загрузка</p> : null}
          {freeQuery.isError ? <p className={styles.error}>{freeQuery.error.message}</p> : null}
          {freeQuery.isSuccess && freePeople.length === 0 ? <p className={styles.hint}>Никого нет</p> : null}
          {freeQuery.isSuccess && freePeople.length > 0 ? invitePicker : null}
        </>
      ) : slot.inviteBlocked ? (
        <div className={styles.requestEmpty}>
          <h3 className={styles.requestEmptyTitle}>Пригласить нельзя</h3>
          <p className={styles.requestEmptyText}>{slot.inviteBlocked}</p>
        </div>
      ) : (
        <>
          {freeQuery.isLoading ? <p className={styles.groupHint}>Загрузка</p> : null}
          {freeQuery.isError ? <p className={styles.error}>{freeQuery.error.message}</p> : null}
          {freeQuery.isSuccess && freePeople.length === 0 ? (
            <div className={styles.requestEmpty}>
              <svg className={styles.requestEmptyIcon} viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
                <circle cx="18" cy="18" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M8 34c1.6-6 5.4-9 10-9s8.4 3 10 9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <circle cx="32" cy="18" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M28 34c.8-4 3.2-6.5 6.5-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <h3 className={styles.requestEmptyTitle}>Пока никого нет</h3>
              <p className={styles.requestEmptyText}>На этот слот никто не отметил свободное время — или танцоры скрыли его.</p>
            </div>
          ) : null}
          {freeQuery.isSuccess && freePeople.length > 0 ? <div className={styles.inviteBox}>{invitePicker}</div> : null}
        </>
      )}
    </section>
  ) : null;

  return (
    <div className={styles.panel}>
      {slotQuery.isLoading ? <p className={styles.status}>Загрузка</p> : null}
      {slotQuery.isError ? (
        slotQuery.error.code === "NETWORK" ? (
          <OfflineBanner compact={Boolean(onClose)}>Этот слот не сохранён на устройстве. Подключитесь к сети, чтобы открыть его полностью.</OfflineBanner>
        ) : (
          <p className={styles.error}>{slotQuery.error.message}</p>
        )
      ) : null}
      {slot && offlineView && !onClose ? (
        <OfflineBanner>Слот можно просмотреть. Запись, приглашения и ответы на запросы появятся, когда будет сеть.</OfflineBanner>
      ) : null}
      {slot ? (
        <article className={[styles.panel, onClose ? styles.slotDialog : ""].filter(Boolean).join(" ")}>
          <div className={styles.cluster}>
            <header className={[onClose ? styles.dialogShell : styles.slotHead, onClose && offlineView ? styles.dialogShellPlain : ""].filter(Boolean).join(" ")}>
              <div className={onClose ? styles.dialogHead : undefined}>
                {onClose ? (
                  <h2 className={styles.dialogTitle} id="slot-dialog-title">
                    {!offlineView ? (
                      <Link
                        className={styles.dialogLink}
                        to={`/slots/${id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Открыть страницу слота"
                      >
                        <span>{slotHeading(new Date(slot.startsAt))}</span>
                        <svg className={styles.dialogLinkIcon} viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                          <path d="M14 5h5v5M19 5l-8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M17 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </Link>
                    ) : null}
                    <span className={offlineView ? undefined : styles.dialogTitlePlain}>{slotHeading(new Date(slot.startsAt))}</span>
                  </h2>
                ) : (
                  <h1 className={styles.title} id="slot-dialog-title">
                    {slotHeading(new Date(slot.startsAt))}
                  </h1>
                )}
                {onClose ? (
                  <button className={styles.close} type="button" aria-label="Закрыть" onClick={onClose}>
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </button>
                ) : null}
              </div>
              {onClose && !pastAdmin ? (
                <div className={styles.dialogNotes}>
                  <p className={styles.panelMeta}>
                    {formatSlotTime(slot.startsAt, slot.endsAt)}, {slot.place}
                    {!dancer && slot.visibility === "closed" ? " · Закрытое" : ""}
                  </p>
                </div>
              ) : null}
              {!onClose ? (
                <>
                  <p className={styles.slotMeta}>
                    {formatSlotTime(slot.startsAt, slot.endsAt)}
                    <span aria-hidden="true"> · </span>
                    {slot.place}
                    {!dancer && slot.visibility === "closed" ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        Закрытое
                      </>
                    ) : null}
                  </p>
                  {slot.status === "cancelled" ? <p className={styles.lead}>Отменён</p> : null}
                  {slot.myPair ? <PairLine pair={slot.myPair} /> : null}
                  <SlotDetails slot={slot} viewerId={session.user.id} />
                </>
              ) : null}
            </header>
            {offlineView && onClose ? (
              <OfflineBanner compact>Слот можно просмотреть. Запись, приглашения и ответы на запросы появятся, когда будет сеть.</OfflineBanner>
            ) : null}
            {showActions ? (
            <div className={[styles.section, slot.myAttendance && !slot.myPair && !started ? styles.slotAlone : ""].filter(Boolean).join(" ")}>
              {error ? <p className={styles.error}>{error}</p> : null}
              {slot.myAttendance && !slot.myPair && !started ? (
                <h2 className={onClose ? styles.lead : styles.slotSectionTitle}>Приду один</h2>
              ) : null}
              <div className={onClose ? styles.slotActionRow : styles.slotActionStack}>
              {open && !slot.myAttendance && !slot.myPair ? (
                <div className={onClose ? styles.slotActionFit : styles.switch}>
                  {slot.myAvailability ? (
                    <button
                      className={[styles.switchStop, onClose ? styles.slotHalf : ""].filter(Boolean).join(" ")}
                      type="button"
                      disabled={run.isPending}
                      onClick={() => {
                        setError("");
                        run.mutate({ path: `/api/slots/${id}/availability`, method: "PUT", body: { open: false } });
                      }}
                    >
                      Не приглашать
                    </button>
                  ) : (
                    <button
                      className={[styles.switchWait, onClose ? styles.slotHalf : ""].filter(Boolean).join(" ")}
                      type="button"
                      disabled={run.isPending}
                      onClick={() => {
                        setError("");
                        run.mutate({ path: `/api/slots/${id}/availability`, method: "PUT", body: { open: true } });
                      }}
                    >
                      Жду приглашения
                    </button>
                  )}
                </div>
              ) : null}
              <div className={onClose ? styles.slotActionFit : styles.row}>
            {open && !slot.myAttendance ? (
              <button
                className={onClose ? `${styles.button} ${styles.slotHalf}` : `${styles.button} ${styles.wide}`}
                type="button"
                disabled={run.isPending}
                onClick={() => {
                  setError("");
                  setConfirming(true);
                }}
              >
                Приду один
              </button>
            ) : null}
            {slot.myAttendance && !slot.myPair && !started ? (
              <button className={onClose ? styles.button : `${styles.button} ${styles.wide}`} type="button" disabled={run.isPending} onClick={() => run.mutate({ path: `/api/slots/${id}/attendance`, method: "DELETE" })}>
                Отменить выбор
              </button>
            ) : null}
            {slot.myAttendance && started ? <p className={styles.hint}>Я иду</p> : null}
              </div>
              </div>
            </div>
            ) : null}
          </div>
          {!dancer && slot ? (
            <section className={compact ? styles.section : styles.inbox} aria-labelledby="slot-attendees-title">
              <h2 className={compact ? styles.lead : styles.slotSectionTitle} id="slot-attendees-title">
                {ended ? "Посетили" : "Записались"}
              </h2>
              {attendeeGroups.length === 0 ? (
                <p className={compact ? styles.hint : styles.groupHint}>Никто не записался</p>
              ) : (
                <ul className={styles.list}>
                  {attendeeGroups.map((group) => (
                    <li className={styles.person} key={group.key}>
                      {group.kind === "pair" ? (
                        <span>
                          <Link className={styles.personLink} to={`/dancers/${group.left.id}`}>
                            {group.left.displayName}
                          </Link>
                          {" · "}
                          <Link className={styles.personLink} to={`/dancers/${group.right.id}`}>
                            {group.right.displayName}
                          </Link>
                        </span>
                      ) : (
                        <span>
                          <Link className={styles.personLink} to={`/dancers/${group.person.id}`}>
                            {group.person.displayName}
                          </Link>
                          {group.person.withPartner ? " · с партнёром" : ""}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
          {onClose ? inviteSection : requestsSection}
          {onClose ? requestsSection : inviteSection}
        </article>
      ) : null}
      {confirming ? (
        <Sheet
          onClose={() => {
            if (!run.isPending) setConfirming(false);
          }}
          labelledBy="attend-confirm-title"
        >
          <div className={styles.dialogHead}>
            <h2 className={styles.dialogTitle} id="attend-confirm-title">
              Приду один
            </h2>
            <button className={styles.close} type="button" aria-label="Закрыть" disabled={run.isPending} onClick={() => setConfirming(false)}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <p className={styles.dialogText}>Займу одно место. Отправленные запросы на это время будут отозваны. Пригласить меня на этот слот будет нельзя.</p>
          {error ? <p className={styles.error}>{error}</p> : null}
          <div className={styles.confirmRow}>
            <button className={`${styles.primary} ${styles.slotHalf}`} type="button" disabled={run.isPending} onClick={confirmChoice}>
              Подтвердить
            </button>
            <button className={`${styles.button} ${styles.slotHalf}`} type="button" disabled={run.isPending} onClick={() => setConfirming(false)}>
              Отмена
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

export function SlotPage() {
  const { id } = useParams();
  const session = useSession();
  const [pendingLogout, setPendingLogout] = useState(false);

  if (session.status === "loading") return <p className={styles.status}>Загрузка</p>;
  if (!session.user) return <Navigate to="/login" replace />;

  async function onLogout() {
    setPendingLogout(true);
    try {
      await logout();
      session.setUser(null);
    } catch {
      setPendingLogout(false);
    }
  }

  return (
    <Shell user={session.user} onLogout={onLogout} pending={pendingLogout}>
      <Link className={styles.back} to="/calendar">
        К календарю
      </Link>
      <SlotPanel id={id} />
    </Shell>
  );
}

function matchesName(name, query) {
  const needle = query.trim().toLocaleLowerCase("ru");
  if (!needle) return true;
  return name.toLocaleLowerCase("ru").includes(needle);
}

function samePlace(prev, next) {
  return prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.maxHeight === next.maxHeight && prev.upward === next.upward;
}

function sameShade(prev, next) {
  return (
    prev &&
    next &&
    prev.top === next.top &&
    prev.left === next.left &&
    prev.right === next.right &&
    prev.bottom === next.bottom &&
    prev.coverTop === next.coverTop &&
    prev.coverLeft === next.coverLeft &&
    prev.width === next.width &&
    prev.height === next.height
  );
}

function visualCover() {
  const viewport = window.visualViewport;
  if (!viewport) {
    return { width: window.innerWidth, height: window.innerHeight };
  }
  return { width: viewport.width, height: viewport.height };
}

function layoutCover() {
  const viewport = window.visualViewport;
  const width = viewport?.width ?? window.innerWidth;
  const top = viewport?.offsetTop ?? 0;
  const visualHeight = viewport?.height ?? window.innerHeight;
  const layoutBottom = Math.max(window.innerHeight, document.documentElement.clientHeight);
  return { width, height: Math.max(visualHeight, layoutBottom - top) };
}

function swallowNextClick() {
  function onClick(event) {
    event.preventDefault();
    event.stopPropagation();
    done();
  }
  function done() {
    document.removeEventListener("click", onClick, true);
    window.clearTimeout(timer);
  }
  const timer = window.setTimeout(done, 500);
  document.addEventListener("click", onClick, true);
}

function containMenuScroll(node) {
  let startY = 0;

  function block(event, deltaY) {
    const room = node.scrollHeight - node.clientHeight;
    if (room <= 0) {
      event.preventDefault();
      return;
    }
    const top = node.scrollTop;
    if ((deltaY < 0 && top <= 0) || (deltaY > 0 && top >= room - 1)) event.preventDefault();
  }

  function onWheel(event) {
    if (!node.contains(event.target)) return;
    block(event, event.deltaY);
  }

  function onTouchStart(event) {
    if (!node.contains(event.target)) return;
    startY = event.touches[0]?.clientY ?? 0;
  }

  function onTouchMove(event) {
    if (!node.contains(event.target)) return;
    const y = event.touches[0]?.clientY ?? startY;
    block(event, startY - y);
    startY = y;
  }

  document.addEventListener("wheel", onWheel, { capture: true, passive: false });
  document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
  document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
  return () => {
    document.removeEventListener("wheel", onWheel, { capture: true });
    document.removeEventListener("touchstart", onTouchStart, { capture: true });
    document.removeEventListener("touchmove", onTouchMove, { capture: true });
  };
}

function menuPlace(field, probe) {
  const rect = field.getBoundingClientRect();
  const origin = probe.getBoundingClientRect();
  const cover = visualCover();
  const top = rect.top - origin.top;
  const bottom = rect.bottom - origin.top;
  const gap = 4;
  const limit = 220;
  const spaceBelow = cover.height - bottom - gap;
  const spaceAbove = top - gap;
  const upward = spaceBelow < 160 && spaceAbove > spaceBelow;
  const anchor = upward ? top - gap : bottom + gap;
  return {
    left: Math.round(rect.left - origin.left),
    top: Math.round(anchor),
    width: Math.round(rect.width),
    maxHeight: Math.round(Math.max(44, Math.min(limit, upward ? spaceAbove : spaceBelow))),
    upward,
  };
}

function InvitePicker({ people, pending, blocked, locked, compact = false, onInvite }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef(null);
  const fieldRef = useRef(null);
  const inputRef = useRef(null);
  const menuRef = useRef(null);
  const activeRef = useRef(null);
  const [place, setPlace] = useState(null);
  const [hole, setHole] = useState(null);
  const matches = people.filter((person) => matchesName(person.displayName, query));
  const activeIndex = active >= 0 && matches.length > 0 ? Math.min(active, matches.length - 1) : -1;

  useLayoutEffect(() => {
    if (!open) return undefined;
    const field = fieldRef.current;
    if (!field) return undefined;
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;pointer-events:none;visibility:hidden";
    document.body.appendChild(probe);
    let frame = 0;

    function updatePlace() {
      const current = fieldRef.current;
      if (!current) return;
      const next = menuPlace(current, probe);
      setPlace((prev) => (prev && samePlace(prev, next) ? prev : next));
      if (!compact) {
        setHole((prev) => (prev === null ? prev : null));
        return;
      }
      const origin = probe.getBoundingClientRect();
      const rect = (inputRef.current ?? current).getBoundingClientRect();
      const cover = layoutCover();
      const nextHole = {
        top: rect.top,
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        coverTop: -origin.top,
        coverLeft: -origin.left,
        width: cover.width,
        height: cover.height,
      };
      setHole((prev) => (sameShade(prev, nextHole) ? prev : nextHole));
    }

    function schedule() {
      updatePlace();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updatePlace);
    }

    function onScroll(event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      schedule();
    }

    updatePlace();
    const observer = new ResizeObserver(schedule);
    let node = field;
    while (node) {
      observer.observe(node);
      node = node.parentElement;
    }
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", onScroll, true);
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", onScroll, true);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      probe.remove();
    };
  }, [compact, open]);

  useEffect(() => {
    if (locked) setOpen(false);
  }, [locked]);

  function hideInvite() {
    setOpen(false);
    inputRef.current?.blur();
  }

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      const target = event.target;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      swallowNextClick();
      hideInvite();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    const item = activeRef.current;
    const menu = menuRef.current;
    if (!open || !item || !menu) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < menu.scrollTop) menu.scrollTop = top;
    else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
  }, [activeIndex, open]);

  useLayoutEffect(() => {
    if (!open || !place) return undefined;
    const menu = menuRef.current;
    if (!menu) return undefined;
    return containMenuScroll(menu);
  }, [open, place]);

  function canAsk(person) {
    return Boolean(person?.canInvite) && !blocked && !pending;
  }

  function onKeyDown(event) {
    if (locked) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      if (matches.length === 0) return;
      setActive(activeIndex < 0 ? 0 : Math.min(activeIndex + 1, matches.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (matches.length === 0) return;
      setActive(activeIndex < 0 ? matches.length - 1 : Math.max(activeIndex - 1, 0));
      return;
    }
    if (event.key === "Enter" && open && activeIndex >= 0 && canAsk(matches[activeIndex])) {
      event.preventDefault();
      invite(matches[activeIndex]);
      return;
    }
    if (event.key === "Escape") hideInvite();
  }

  async function invite(person) {
    if (!canAsk(person)) return;
    try {
      await onInvite(person.id);
    } catch {
      // The request error is shown above the form.
    }
  }

  return (
    <div className={styles.combo} ref={rootRef}>
      <div className={styles.comboField} ref={fieldRef}>
        <FloatField label="Имя">
        <input
          ref={inputRef}
          className={styles.input}
          role="combobox"
          aria-expanded={open}
          aria-controls="invite-list"
          aria-autocomplete="list"
          aria-disabled={locked}
          aria-label="Поиск по имени"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={locked}
          value={query}
          onChange={(event) => {
            if (locked) return;
            setQuery(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            if (!locked) setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        </FloatField>
        <button
          className={styles.comboToggle}
          type="button"
          aria-label={open ? "Скрыть список" : "Показать список"}
          aria-expanded={open}
          disabled={locked}
          onClick={() => {
            if (!locked) setOpen((value) => !value);
          }}
        >
          ▾
        </button>
      </div>
      {open && !locked && place
        ? createPortal(
            <>
              {hole ? <InviteShade rect={hole} onClose={hideInvite} /> : null}
              <ul
              className={[styles.menu, compact ? styles.menuCompact : "", hole ? styles.menuLift : ""].filter(Boolean).join(" ")}
              id="invite-list"
              role="list"
              ref={menuRef}
              style={{
                left: place.left,
                top: place.top,
                width: place.width,
                maxHeight: place.maxHeight,
                transform: place.upward ? "translateY(-100%)" : undefined,
              }}
            >
              {matches.map((person, index) => (
                <li
                  key={person.id}
                  className={styles.option}
                  ref={index === activeIndex ? activeRef : null}
                >
                  <Link className={`${styles.optionName} ${styles.personLink}`} to={`/dancers/${person.id}`}>
                    {person.displayName}
                  </Link>
                  {person.requestStatus && person.requestStatus !== "cancelled" ? <RequestStatus status={person.requestStatus} /> : null}
                  <button
                    className={`${styles.button} ${styles.invite}`}
                    type="button"
                    disabled={!canAsk(person)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => invite(person)}
                  >
                    Пригласить
                  </button>
                </li>
              ))}
              {matches.length === 0 ? <li className={styles.menuEmpty}>Никого нет</li> : null}
            </ul>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

function InviteShade({ rect, onClose }) {
  const { width, height } = rect;
  return (
    <svg
      className={styles.inviteShade}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ top: rect.coverTop, left: rect.coverLeft, width, height }}
    >
      <path
        d={inviteShadePath(rect, width, height)}
        fill="var(--overlay)"
        fillRule="evenodd"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          swallowNextClick();
          onClose();
        }}
      />
    </svg>
  );
}

function inviteShadePath(rect, width, height) {
  const holeWidth = rect.right - rect.left;
  const holeHeight = rect.bottom - rect.top;
  const radius = Math.min(10, holeWidth / 2, holeHeight / 2);
  return `M 0 0 H ${width} V ${height} H 0 Z ${roundedHole(rect.left, rect.top, holeWidth, holeHeight, radius)}`;
}

function roundedHole(x, y, width, height, radius) {
  return [
    `M ${x + radius} ${y}`,
    `H ${x + width - radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + width} ${y + radius}`,
    `V ${y + height - radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + width - radius} ${y + height}`,
    `H ${x + radius}`,
    `A ${radius} ${radius} 0 0 1 ${x} ${y + height - radius}`,
    `V ${y + radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + radius} ${y}`,
    "Z",
  ].join(" ");
}

function attendanceGroups(attendees) {
  const seen = new Set();
  const groups = [];
  for (const person of attendees ?? []) {
    if (person.partnerId) {
      const key = [person.id, person.partnerId].sort().join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      const left = { id: person.id, displayName: person.displayName };
      const right = { id: person.partnerId, displayName: person.partnerName || "партнёр" };
      const ordered = [left, right].sort((a, b) => a.displayName.localeCompare(b.displayName, "ru") || a.id.localeCompare(b.id));
      groups.push({ key, kind: "pair", left: ordered[0], right: ordered[1] });
      continue;
    }
    groups.push({ key: person.id, kind: "solo", person });
  }
  return groups;
}

function visibleRequests(requests) {
  const seen = new Set();
  const visible = [];
  for (const item of requests ?? []) {
    if (item.status === "cancelled") continue;
    const key = `${item.direction}:${item.otherId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    visible.push(item);
  }
  return visible;
}

function slotHeading(date) {
  const text = formatDayTitle(date);
  return text ? text[0].toLocaleUpperCase("ru") + text.slice(1) : text;
}

function SlotDetails({ slot, viewerId }) {
  if (!slot.description && !slot.responsible) return null;
  const responsible = slot.responsible;
  return (
    <>
      {slot.description ? <p className={styles.note}>{slot.description}</p> : null}
      {responsible ? (
        <p className={styles.lead}>
          Ответственный за сампо:{" "}
          <Link className={styles.personLink} to={responsible.id === viewerId ? "/me" : `/dancers/${responsible.id}`}>
            {responsible.displayName}
          </Link>
        </p>
      ) : null}
    </>
  );
}

function PairLine({ pair }) {
  return (
    <p className={styles.slotPair}>
      Пара с{" "}
      <Link className={styles.personLink} to={`/dancers/${pair.partnerId}`}>
        {pair.partnerName}
      </Link>
    </p>
  );
}

