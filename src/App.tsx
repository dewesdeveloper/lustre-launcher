import { BrowserRouter, HashRouter, Routes, Route, useLocation, useNavigate, useOutlet } from "react-router-dom";
import { useEffect, lazy, Suspense, type ComponentType } from 'react';
import Home from "./pages/Home/home";
import Login from './pages/authorization/Login';
import LibraryPage from './pages/library/Library';
import MainLayout from './MainLayout';
import { PublicContentShell } from './components/PublicContentShell';
import { SiteFooter } from './components/OfficialLinks';
import NotFoundPage from "./pages/NotFound";
import { ProtectedRoute } from "./context/ProtectedRoute";
import { admin } from "./admin";
import { applyRouteSeo } from './seo/seo';
import { OfflineGate } from './components/OfflineGate';
import { DialogProvider } from './components/Dialogs'; 
import { AdultGateProvider } from './components/AdultGate/AdultGate';
import PageTransition from './components/PageTransition';
import { useAuth } from './context/AuthContext';
import { BanScreen } from './components/BanScreen';

// Страницы грузятся при первом заходе: раньше все 50+ страниц (магазин, сообщества, админка,
// оверлей…) собирались в один файл на 2,7 МБ и разбирались при каждом запуске лаунчера.
// Сразу — только то, что видно на старте: вход, главная, библиотека.
// Сайт после выкладки новой версии: у открытой вкладки старые файлы страниц пропадают с сервера —
// один раз перезагружаем страницу, чтобы она взяла новую сборку, а не показывала пустой экран
function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch((err) => {
    const KEY = 'lh_chunk_reload';
    try {
      const last = Number(sessionStorage.getItem(KEY)) || 0;
      if (Date.now() - last > 60_000) {
        sessionStorage.setItem(KEY, String(Date.now()));
        window.location.reload();
        return new Promise<never>(() => {});
      }
    } catch { /* sessionStorage недоступен — просто покажем ошибку */ }
    throw err;
  }));
}
const StorePage = lazyPage(() => import('./pages/market/StorePage').then((m) => ({ default: m.StorePage })));
const RecommendationsPage = lazyPage(() => import('./pages/market/RecommendationsPage').then((m) => ({ default: m.RecommendationsPage })));
const TrendsPage = lazyPage(() => import('./pages/market/TrendsPage').then((m) => ({ default: m.TrendsPage })));
const Register = lazyPage(() => import('./pages/authorization/Register'));
const ResetPassword = lazyPage(() => import('./pages/authorization/ResetPassword'));
const LibraryGamePage = lazyPage(() => import('./pages/library/LibraryGamePage'));
const CommunityPage = lazyPage(() => import('./pages/community/CommunityPage'));
const CreateCommunityPage = lazyPage(() => import('./pages/community/CreateCommunityPage'));
const CommunityInvitePage = lazyPage(() => import('./pages/community/CommunityInvitePage'));
const CommunityDetailPage = lazyPage(() => import('./pages/community/CommunityDetailPage'));
const CommunityPostPage = lazyPage(() => import('./pages/community/CommunityPostPage'));
const WorkshopItemPage = lazyPage(() => import('./pages/community/WorkshopItemPage'));
const GuidePage = lazyPage(() => import('./pages/community/GuidePage'));
const GuideEditorPage = lazyPage(() => import('./pages/community/GuideEditorPage'));
const DiscussionsPage = lazyPage(() => import('./pages/community/DiscussionsPage'));
const TopUsersPage = lazyPage(() => import('./pages/community/TopUsersPage'));
const ProfilePage = lazyPage(() => import('./pages/profile/Profile'));
const BadgesPage = lazyPage(() => import('./pages/profile/BadgesPage'));
const ActivityPage = lazyPage(() => import('./pages/activity/ActivityPage'));
const AboutPage = lazyPage(() => import('./pages/about/AboutPage'));
const PrivacyPage = lazyPage(() => import('./pages/help/PrivacyPage'));
const LegalInfoPage = lazyPage(() => import('./pages/help/LegalInfoPage'));
const SubscriberAgreementPage = lazyPage(() => import('./pages/help/SubscriberAgreementPage'));
const TermsPage = lazyPage(() => import('./pages/help/TermsPage'));
const EditProfilePage = lazyPage(() => import('./pages/profile/EditProfile'));
const AddFriend = lazyPage(() => import('./pages/friends/AddFriend'));
const FriendsLayout = lazyPage(() => import('./pages/friends/FriendsLayout'));
const FriendsList = lazyPage(() => import('./pages/friends/FriendsList'));
const DownloadsPage = lazyPage(() => import('./pages/market/DownloadsPage'));
const GameDetailsPage = lazyPage(() => import('./pages/market/GameDetailsPage'));
const SettingsPage = lazyPage(() => import('./pages/settings/SettingsPage'));
const FriendsStandalone = lazyPage(() => import('./pages/friends/FriendsStandalone'));
const OverlayPage = lazyPage(() => import('./pages/overlay/OverlayPage'));
const OverlayToastsPage = lazyPage(() => import('./pages/overlay/OverlayToastsPage'));
const OverlayHudPage = lazyPage(() => import('./pages/overlay/OverlayHudPage'));
const ModerationPage = lazyPage(() => import('./pages/moderation/ModerationPage'));
const AccountPickerPage = lazyPage(() => import('./pages/authorization/AccountPickerPage'));
const CosmeticsShopPage = lazyPage(() => import('./pages/shop/CosmeticsShopPage'));
const CoinHistoryPage = lazyPage(() => import('./pages/shop/CoinHistoryPage'));
const AppearancePage = lazyPage(() => import('./pages/shop/AppearancePage'));
const SubscriptionsPage = lazyPage(() => import('./pages/shop/SubscriptionsPage'));
const RedeemPage = lazyPage(() => import('./pages/shop/RedeemPage'));
const NewsPage = lazyPage(() => import('./pages/market/NewsPage'));
const InventoryPage = lazyPage(() => import('./pages/inventory/InventoryPage'));
const SupportPage = lazyPage(() => import('./pages/support/SupportPage'));
const SupportManagePage = lazyPage(() => import('./pages/support/SupportManagePage'));
const ChatWindow = lazyPage(() => import('./pages/chat/ChatWindow'));
const UpdateWindow = lazyPage(() => import('./pages/update/UpdateWindow'));
const PaymentResultPage = lazyPage(() => import('./pages/payment/PaymentResultPage'));
const WishlistPage = lazyPage(() => import('./pages/market/WishlistPage'));

export const isElectron = typeof window !== 'undefined' && !!(window as any).electron;
export const isWeb = !isElectron;

/**
 * Роутер: web — BrowserRouter (чистые URL /store, /about без '#'),
 * десктоп (Electron) — HashRouter: рендерер грузится с file://, где
 * history.pushState работает с ограничениями (origin 'null').
 */
export const Router = isWeb ? BrowserRouter : HashRouter;

/**
 * Оболочка публичных страниц: политика, соглашение, справка и поддержка
 * открываются без входа в аккаунт. Не залогиненному пользователю страница
 * рендерится сама по себе (как документ), залогиненному — внутри шелла лаунчера.
 */
function PublicShell() {
  const { user, isLoading } = useAuth();
  const outlet = useOutlet();

  if (isLoading) {
    return (
      <div className="h-screen w-full bg-main-bg flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-accent" />
      </div>
    );
  }

  if (!user) return <>{outlet}<SiteFooter /></>;
  return <MainLayout>{outlet}</MainLayout>;
}

/** Заголовок и мета-теги текущего маршрута (веб) */
function RouteSeo() {
  const { pathname } = useLocation();
  useEffect(() => { applyRouteSeo(pathname); }, [pathname]);
  return null;
}

export default function App() {

  return (
    <DialogProvider>
      <Router>
      <AdultGateProvider>
      <PageTransition />
      <TrayNavigation />
      <RouteSeo />
      <BanScreen />
      <Suspense fallback={null}>
      <Routes>
        {/* окно «Друзья» лаунчера — без общей шапки и боковых панелей */}
        <Route path="/friends-window" element={<FriendsStandalone />} />

        {/* --- Игровой оверлей (отдельное поверх-окно) --- */}
        <Route path="/overlay" element={<OverlayPage />} />
        <Route path="/overlay-toasts" element={<OverlayToastsPage />} />
        <Route path="/overlay-hud" element={<OverlayHudPage />} />

        {/* --- Окно «Кто играет?» (выбор аккаунта) --- */}
        <Route path="/account-picker" element={<AccountPickerPage />} />

        {/* --- Окно чата (без MainLayout) --- */}
        <Route path="/chat-window" element={<ChatWindow />} />

        {/* --- Окно обновления (без MainLayout) --- */}
        <Route path="/update" element={<UpdateWindow />} />

        {/* --- Окно групповых чатов (без MainLayout) --- */}

        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/settings" element={<SettingsPage />} />

        {/* Публичные страницы: доступны без входа — на них ведут ссылки
            чекбоксов согласия и футер страниц авторизации */}
        <Route element={<PublicShell />}>
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/legal" element={<LegalInfoPage />} />
          <Route path="/subscriber-agreement" element={<SubscriberAgreementPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/support" element={<OfflineGate><SupportPage /></OfflineGate>} />
        </Route>

        {/* Публичный контент: витрина About (только web), каталог игр,
            страница игры и сообщества — открываются без авторизации.
            Гость получает навбар с кнопками «Войти»/«Регистрация» (PublicContentShell),
            залогиненный пользователь — обычный MainLayout. */}
        <Route element={<PublicContentShell />}>
          {isWeb && <Route path="/about" element={<AboutPage />} />}
          <Route path="/store" element={<OfflineGate><StorePage /></OfflineGate>} />
          <Route path="/wishlist" element={<OfflineGate><WishlistPage /></OfflineGate>} />
          <Route path="/store/recommendations" element={<OfflineGate><RecommendationsPage /></OfflineGate>} />
          <Route path="/store/trends" element={<OfflineGate><TrendsPage /></OfflineGate>} />
          {/* цены Pro и пакетов валюты видны без входа (требование к продажам на расстоянии) */}
          <Route path="/subscriptions" element={<OfflineGate><SubscriptionsPage /></OfflineGate>} />
          {/* активация ключа или покупки: сюда GGSEL возвращает покупателя (?uniquecode=…) */}
          <Route path="/redeem" element={<OfflineGate><RedeemPage /></OfflineGate>} />
          <Route path="/games/:id" element={<OfflineGate><GameDetailsPage /></OfflineGate>} />
          <Route path="/community" element={<OfflineGate><CommunityPage /></OfflineGate>} />
          <Route path="/community/discussions" element={<OfflineGate><DiscussionsPage /></OfflineGate>} />
          <Route path="/community/top" element={<OfflineGate><TopUsersPage /></OfflineGate>} />
          <Route path="/community/:id" element={<OfflineGate><CommunityDetailPage /></OfflineGate>} />
          <Route path="/community/:id/post/:postId" element={<OfflineGate><CommunityPostPage /></OfflineGate>} />
          <Route path="/community/workshop/:itemId" element={<OfflineGate><WorkshopItemPage /></OfflineGate>} />
          <Route path="/community/guide/:guideId" element={<OfflineGate><GuidePage /></OfflineGate>} />

          {/* Страницы только для вошедших — внутри той же оболочки, что магазин и сообщества:
              раньше у них был свой MainLayout, и переход «Магазин → Библиотека» разбирал и
              собирал заново весь лаунчер (шапку, фон, чат, опросы сервера) — это и подвисало */}
          <Route element={<ProtectedRoute />}>
            <Route index element={<Home />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/library/games/:id" element={<LibraryGamePage />} />
            <Route path="/cosmetics" element={<OfflineGate><CosmeticsShopPage /></OfflineGate>} />
<Route path="/shop/history" element={<OfflineGate><CoinHistoryPage /></OfflineGate>} />
<Route path="/shop/packages" element={<OfflineGate><CosmeticsShopPage /></OfflineGate>} />
            <Route path="/appearance" element={<OfflineGate><AppearancePage /></OfflineGate>} />
            <Route path="/news" element={<OfflineGate><NewsPage /></OfflineGate>} />
            <Route path="/inventory" element={<OfflineGate><InventoryPage /></OfflineGate>} />
            <Route path="/support/manage" element={<OfflineGate><SupportManagePage /></OfflineGate>} />
            <Route path="/moderation" element={<OfflineGate><ModerationPage /></OfflineGate>} />
            <Route path="/community/create" element={<OfflineGate><CreateCommunityPage /></OfflineGate>} />
            <Route path="/community/:id/guides/new" element={<OfflineGate><GuideEditorPage /></OfflineGate>} />
            <Route path="/community/invite/:code" element={<OfflineGate><CommunityInvitePage /></OfflineGate>} />
            <Route path="/downloads" element={<OfflineGate><DownloadsPage /></OfflineGate>} />
            {/* Результат оплаты RollyPay (возврат из платёжной формы через lustre://payment/result) */}
            <Route path="/payment/result" element={<OfflineGate><PaymentResultPage /></OfflineGate>} />


            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/:username" element={<ProfilePage />} />
            <Route path="/profile/edit" element={<EditProfilePage />} />
            <Route path="/profile/badges" element={<BadgesPage />} />
<Route path="/activity" element={<OfflineGate><ActivityPage /></OfflineGate>} />

            <Route path="/friends" element={<OfflineGate><FriendsLayout /></OfflineGate>}>
              <Route index element={<FriendsList />} />
              <Route path="add" element={<AddFriend />} />
            </Route>
            {/* Админка — закрытый модуль (src/admin.ts); в сборке из открытого кода её нет */}
            {admin?.adminRoutes}
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
      </AdultGateProvider>
      </Router>
    </DialogProvider>
  );
}

function TrayNavigation() {
  const navigate = useNavigate();
  const electron = (window as any).electron;

  useEffect(() => {
    if (!electron?.onNavigate) return;
    const handler = (route: string) => navigate(route);
    return electron.onNavigate(handler);
  }, [navigate, electron]);

  return null;
}