import styles from "./OfflineBanner.module.scss";

export function OfflineScreen({ onRetry, children }) {
  return (
    <main className={styles.screen}>
      <OfflineBanner>{children ?? "Проверьте подключение и попробуйте снова. Без сети можно открыть уже сохранённые слоты и запросы."}</OfflineBanner>
      {onRetry ? (
        <button className={styles.retry} type="button" onClick={onRetry}>
          Повторить
        </button>
      ) : null}
    </main>
  );
}

export function OfflineBanner({ children }) {
  return (
    <div className={styles.note} role="status">
      <svg className={styles.icon} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path
          d="M2 8.5c3.2-3 6.6-4.5 10-4.5 1.2 0 2.4.2 3.5.5M6.2 12.2c2.3-1.9 4.8-2.8 7.3-2.7M3 3l18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path d="M8.4 16.2a5.6 5.6 0 0 1 3.6-1.3c.7 0 1.4.1 2 .4M12 20.2h.01" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <div className={styles.copy}>
        <p className={styles.title}>Нет сети</p>
        <p className={styles.text}>{children}</p>
      </div>
    </div>
  );
}
