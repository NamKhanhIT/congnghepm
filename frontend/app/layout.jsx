import './design.css';
import './component-styles.css';
import './globals.css';
import './ux.css';
import './sprint.css';
// Giao diện mới
import './theme.css';
import './shell.css';
import './screens.css';

import { Literata, JetBrains_Mono } from 'next/font/google';
import { SessionProvider } from '../components/SessionProvider.jsx';
import { ToastProvider } from '../components/ToastProvider.jsx';
import { SpriteHost } from '../components/Icon.jsx';

// Font chữ
const serif = Literata({
  subsets: ['latin', 'vietnamese'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  variable: '--font-literata',
  display: 'swap',
});
const mono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500'],
  variable: '--font-jbmono',
  display: 'swap',
  preload: false,
});

export const metadata = {
  title: { default: 'Hệ thống quản lý dự án', template: '%s · QLDA' },
  description: 'Quản lý không gian làm việc, dự án, sprint, công việc và commit GitHub theo Scrum.',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#F3F5F7' };

export default function RootLayout({ children }) {
  return (
    <html lang="vi" className={`${serif.variable} ${mono.variable}`}>
      <body>
        <SpriteHost />
        <ToastProvider>
          <SessionProvider>{children}</SessionProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
