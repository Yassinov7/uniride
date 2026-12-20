import './globals.css'
import { Toaster } from 'react-hot-toast';

import GlobalSpinner from '@/components/ui/GlobalSpinner';
import SessionBoundary from '@/components/SessionBoundary';
import PWAInstallProvider from '@/components/PWAInstallProvider';

export default function RootLayout({ children }) {


  return (
    <html lang="ar" dir="rtl">
      <head>
        {/* <!-- Basic Info --> */}
        <title>UniRide</title>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="description" content="نظام ذكي لتنظيم نقل الطلاب بين الجامعة والبيت" />
        <meta name="theme-color" content="#2563eb" />
        <meta name="background-color" content="#eff6ff" />
        <meta name="apple-mobile-web-app-title" content="UniRide" />
        <meta name="application-name" content="UniRide" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="mobile-web-app-capable" content="yes" />

        {/* <!-- PWA Manifest --> */}
        <link rel="manifest" href="/webmanifest.json?v=20261220" />

        {/* <!-- Favicons --> */}
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=20261220" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=20261220" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=20261220" />
        <link rel="shortcut icon" href="/favicon.ico?v=20261220" />

        {/* <!-- Windows Tiles --> */}
        <meta name="msapplication-TileColor" content="#2563eb" />
        <meta name="msapplication-TileImage" content="/android-chrome-192x192.png?v=20261220" />
      </head>


      <body>
        <PWAInstallProvider>
          <SessionBoundary />
          <Toaster position="top-center" reverseOrder={false} containerStyle={{ top: 'max(16px, env(safe-area-inset-top))' }} toastOptions={{ duration: 4000, style: { borderRadius: '16px', padding: '14px 18px', fontFamily: 'inherit', fontSize: '14px', maxWidth: '90vw', direction: 'rtl', border: '1px solid #e2e8f0', boxShadow: '0 8px 30px #0f172a12' }, success: { iconTheme: { primary: '#2563eb', secondary: '#fff' } }, error: { duration: 5500 } }} />
          <GlobalSpinner />
          {children}
        </PWAInstallProvider>
      </body>
    </html>
  );
}
