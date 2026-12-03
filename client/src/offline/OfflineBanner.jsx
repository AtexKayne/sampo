import { useEffect, useState } from "react";
import styles from "./OfflineBanner.module.scss";

const SHOW_AFTER_MS = 2000;

export function OfflineScreen({ onRetry, children }) {
  return (
    <main className={styles.screen}>
      <OfflineBanner wait={false}>
        {children ?? "Проверьте подключение и попробуйте снова. Без сети можно открыть уже сохранённые слоты и запросы."}
      </OfflineBanner>
      {onRetry ? (
        <button className={styles.retry} type="button" onClick={onRetry}>
          Повторить
        </button>
      ) : null}
    </main>
  );
}

export function OfflineBanner({ children, compact = false, wait = true }) {
  const [visible, setVisible] = useState(!wait);
  useEffect(() => {
    if (!wait) return undefined;
    const timer = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [wait]);
  if (!visible) return null;
  return (
    <div className={[styles.wrap, compact ? styles.wrapCompact : ""].filter(Boolean).join(" ")}>
      <button
        className={styles.note}
        type="button"
        title="Обновить страницу"
        onClick={() => window.location.reload()}
      >
        <svg className={styles.icon} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <circle className={styles.dot} cx="12" cy="19" r="1.5" />
          <path d="M9.17 16.17a4 4 0 0 1 5.66 0M5.99 12.99a8.5 8.5 0 0 1 12.02 0M2.81 9.81a13 13 0 0 1 18.38 0" />
          <path className={styles.slashGap} d="M4.5 2.5 21.5 19.5" />
          <path d="M4.5 2.5 21.5 19.5" />
        </svg>
        <div className={styles.copy}>
          <p className={styles.title}>Нет сети</p>
          <p className={styles.text}>{children}</p>
        </div>
      </button>
    </div>
  );
}
