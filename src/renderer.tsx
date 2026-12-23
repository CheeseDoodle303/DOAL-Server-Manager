import React from 'react';
import ReactDOM from 'react-dom/client';

const root = document.getElementById('root');
if (!root) throw new Error('DOAL root element is missing.');
const host = root;

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function startupFailure(error: unknown) {
  console.error('DOAL startup failed:', error);
  const panel = document.createElement('section');
  panel.style.cssText = 'padding:32px;color:#eee;background:#151618;font:15px system-ui;min-height:100vh;box-sizing:border-box';
  const title = document.createElement('h2');
  title.textContent = 'DOAL could not start';
  const detail = document.createElement('p');
  detail.textContent = message(error);
  detail.setAttribute('role','alert');
  detail.style.overflowWrap = 'anywhere';
  const retry = document.createElement('button');
  retry.textContent = 'Reload DOAL';
  retry.style.cssText='font:600 14px system-ui;background:#c9dfff;color:#10151b;border:1px solid #a2caff;padding:9px 14px;border-radius:6px;cursor:pointer';
  retry.onclick = () => location.reload();
  panel.append(title, detail, retry);
  host.replaceChildren(panel);
  retry.focus();
}

class AppBoundary extends React.Component<React.PropsWithChildren, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: message(error) };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('DOAL render failure:', error, info.componentStack);
  }
  render() {
    if (this.state.error !== null) return (
      <main style={{ padding: 32, background: '#151618', color: '#eee', minHeight: '100vh' }}>
        <h2>DOAL encountered an error</h2>
        <p role="alert">{this.state.error}</p>
        <button className="primary-button" onClick={() => location.reload()}>Reload DOAL</button>
      </main>
    );
    return this.props.children;
  }
}

window.addEventListener('error', event => console.error('DOAL runtime error:', event.error || event.message));
window.addEventListener('unhandledrejection', event => console.error('DOAL rejected request:', event.reason));
const loading = document.createElement('div');
loading.style.cssText = 'padding:32px;background:#151618;color:#eee;min-height:100vh;font:15px system-ui;box-sizing:border-box';
loading.setAttribute('role', 'status');
loading.textContent = 'Starting DOAL...';
host.replaceChildren(loading);

async function boot() {
  try {
    if (!window.doal || typeof window.doal.accountAction !== 'function') {
      throw new Error('The desktop bridge did not load. Restart DOAL.');
    }
    const [, { default: App }] = await Promise.all([import('./index.css'), import('./App')]);
    const renderer = ReactDOM.createRoot(host);
    renderer.render(<AppBoundary><App /></AppBoundary>);
  } catch (error) {
    startupFailure(error);
    return;
  }
  try {
    window.doal?.automationEvents?.(detail => {
      window.dispatchEvent(new CustomEvent('doal-notification', { detail }));
    });
  } catch (error) {
    console.error('Automation notification initialization failed:', error);
  }
}
void boot();
