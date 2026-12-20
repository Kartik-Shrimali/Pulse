import { Outlet } from 'react-router';
import Header from './Header.jsx';

// Shell for every logged-in page: the header once, then the page itself.
export default function Layout() {
  return (
    <>
      <Header />
      <Outlet />
    </>
  );
}
