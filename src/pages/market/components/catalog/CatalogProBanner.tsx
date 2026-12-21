import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../../context/AuthContext';

export default function CatalogProBanner() {
  const { user } = useAuth();
  if (user?.profile?.is_pro) return null;

  return (
    <Link to="/subscriptions"
      className="group @container relative isolate mb-8 block overflow-hidden border-2 border-amber-300 shadow-[0_0_24px_#ff538c40] transition-shadow hover:shadow-[0_0_32px_#ffb30066] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 [.store-hero+&]:-mt-5"
      style={{ background: 'radial-gradient(ellipse 25% 145% at 8% 55%, #ff9a00a6, transparent), radial-gradient(ellipse 42% 140% at 100% 110%, #ff006a, transparent), linear-gradient(115deg, #981748, #340d43 32%, #220c45 60%, #8a168e)' }}>
      <span aria-hidden className="pointer-events-none absolute inset-0 -z-10"
        style={{ background: 'repeating-linear-gradient(115deg, transparent 0 14px, #ffdb7a26 14px 17px)', maskImage: 'linear-gradient(to right, black, transparent 27% 62%, black)' }} />
      <div className="grid min-h-48 grid-cols-[auto_1fr] items-center gap-x-4 gap-y-5 px-5 py-7 @2xl:grid-cols-[auto_1fr_auto] @2xl:gap-x-7 @2xl:px-8 @4xl:px-12 @4xl:py-10">
      <svg aria-hidden viewBox="-6 -4 52 42" className="w-16 drop-shadow-[0_0_14px_#ffbe00bb] @lg:w-24 @4xl:w-40" shapeRendering="crispEdges">
        <path fill="#fff7bc" d="M-5 18h2v-3h1v3h2v1h-2v3h-1v-3h-2zM38 0h2v-3h1v3h2v1h-2v3h-1V1h-2zM37 28h3v-3h1v3h3v1h-3v3h-1v-3h-3zM11 1h2v2h-2zM1 30h2v2H1z"/>
        <path fill="#d97706" d="M4 10h4v4h6v-4h4V6h4v4h4v4h6v-4h4v10h-2v8H6v-8H4z"/>
        <path fill="#fcd34d" d="M4 8h4v4h4v4h4v-6h2V6h4v4h2v6h4v-4h4V8h4v10h-2v4H6v-4H4zM6 24h28v2H6z"/>
        <path fill="#fff3bf" d="M2 4h4v4H2zM18 1h4v4h-4zM34 4h4v4h-4zM6 18h2v4H6z"/>
        <path fill="#fff9bd" d="M8 24h18v1H8zM28 24h4v1h-4zM16 12h2v4h-2zM18 6h2v6h-2z"/>
        <path fill="#ec0061" d="M18 15h1v-1h2v1h1v4h-1v1h-2v-1h-1zM10 17h2v2h-2zM28 17h2v2h-2z"/>
        <path fill="#ffb5ce" d="M19 15h1v2h-1z"/>
      </svg>
      <div className="contents @2xl:block">
        <div className="tl-head text-[clamp(17px,3.2cqw,38px)] leading-tight text-white [text-shadow:0_3px_0_#590d46]">Lustre <span className="text-amber-300 [text-shadow:0_0_18px_#ffb00099,0_3px_0_#9e4200]">PRO</span></div>
        <p className="col-span-2 max-w-[660px] text-base leading-snug text-white @2xl:mt-3 @4xl:text-lg">Автоперевод поддерживаемых игр на русский, облачные сохранения и настройка баннера профиля.</p>
      </div>
      <span className="tl-head col-span-2 inline-flex items-center justify-center gap-3 border-t-2 border-yellow-100 bg-linear-to-b from-yellow-200 to-amber-400 px-6 py-4 text-[13px] text-[#280c23] shadow-[0_5px_0_#be5000,0_0_24px_#ffbd0066] transition-transform group-hover:-translate-y-1 motion-reduce:transform-none @2xl:col-span-1 @4xl:px-8 @4xl:py-5 @4xl:text-[15px]">
        Оформить Pro <ArrowRight size={22} aria-hidden />
      </span>
      </div>
    </Link>
  );
}
