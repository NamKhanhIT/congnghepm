import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './design.css';
import './component-styles.css';
import './globals.css';
import './ux.css';
import './sprint.css';

import { SessionProvider } from '../components/SessionProvider.jsx';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { SpriteHost } from '../components/Icon.jsx';

export const metadata = {
  title: 'Hệ thống quản lý dự án',
  description: 'Quản lý dự án, sprint, task và liên kết commit GitHub cho nhóm học tập.',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#1B4380' };

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body>
        <SpriteHost />
        <ToastProvider>
          <SessionProvider>{children}</SessionProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
