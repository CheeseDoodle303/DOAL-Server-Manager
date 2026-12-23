import type {ReactNode} from 'react';

export function FeaturePanelMessage({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  if (!message) return null;
  return (
    <div role={error ? "alert" : "status"}
      style={{
        padding: '11px 14px',
        marginTop: 14,
        borderRadius: 8,
        background: error ? 'rgba(239,68,68,.10)' : 'rgba(34,197,94,.10)',
        color: error ? '#f87171' : '#4ade80',
        fontSize: 13,
      }}
    >
      {message}
    </div>
  );
}

export function FeaturePanelHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 16,
        flexWrap: 'wrap',
        marginBottom: 20,
      }}
    >
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2>
        <p style={{ margin: '6px 0 0', opacity: 0.65, fontSize: 13 }}>
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}

export function FeaturePanelCard({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        border: '1px solid var(--border, rgba(255,255,255,.09))',
        background: 'var(--panel, rgba(255,255,255,.025))',
        borderRadius: 10,
        padding: 16,
        marginBottom: 12,
      }}
    >
      {children}
    </div>
  );
}
