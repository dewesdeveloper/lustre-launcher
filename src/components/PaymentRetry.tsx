import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiErrorMessage } from '../api/errors';
import { createCoinPayment, createProPayment, openPaymentUrl, type PaymentOrderView } from '../api/payments';

export function PaymentRetry({ order, onReplace }: {
  order: PaymentOrderView;
  onReplace: (next: PaymentOrderView) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function retry() {
    if (busy) return;
    setBusy(true);
    setError('');
    const tab = (window as any).electron ? null : window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const create = order.product_type === 'pro' ? createProPayment : createCoinPayment;
      const next = await create(order.product_id, order.order_id);
      if (!active.current) { tab?.close(); return; }
      if (!next.payment_url || next.payment_url === order.payment_url || next.order_id === order.order_id || next.status !== 'pending') {
        tab?.close();
        setError('Не удалось получить новую ссылку. Проверьте статус оплаты.');
        return;
      }
      onReplace(next);
      if (tab && !tab.closed) tab.location.replace(next.payment_url);
      else openPaymentUrl(next.payment_url);
    } catch (e) {
      tab?.close();
      setError(apiErrorMessage(e, 'Не удалось создать новый платёж. Проверьте статус оплаты.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full">
      <p className="tl-term text-[13px] tl-muted mb-3">
        Если QR-код недействителен, запросите новый и выберите СБП. Старый код может ещё работать.
        Если деньги уже списаны, не платите повторно.
      </p>
      <button onClick={retry} disabled={busy} className="tl-btn disabled:opacity-50">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        {busy ? 'Проверяем оплату…' : 'Получить новый QR-код'}
      </button>
      {error && <p role="alert" className="tl-term text-[13px] text-red-400 mt-2">{error}</p>}
    </div>
  );
}
