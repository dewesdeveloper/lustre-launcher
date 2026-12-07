import { NavbarTop } from './NavbarTop';
import { NavbarBottom } from './NavbarBottom';
import { HolidayGarland } from '../../components/HolidayDecor';

/** Шапка приложения: верхняя полоса (логотип, профиль, окно) и строка разделов. */
export const Navbar = () => (
  <header className="relative left-0 z-[100] flex w-full flex-col shadow-2xl">
    <NavbarTop />
    <NavbarBottom />
    {/* holiday: гирлянда с сосульками под шапкой */}
    <HolidayGarland />
  </header>
);
