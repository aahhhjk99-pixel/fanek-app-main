import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

const BASE = '/fanek-app-main';

/**
 * HTML للجذر على الويب — PWA قابل للتثبيت + إزالة هالة التركيز.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no"
        />
        <meta name="theme-color" content="#0A0E17" />
        <meta name="color-scheme" content="dark light" />
        <meta name="description" content="منصة فنيك للخدمات الفنية المنزلية" />
        <meta name="application-name" content="فنيك" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="فنيك" />
        <meta name="msapplication-TileColor" content="#0A0E17" />
        <meta name="format-detection" content="telephone=no" />

        <link rel="manifest" href={`${BASE}/manifest.webmanifest`} />
        <link rel="icon" type="image/png" sizes="32x32" href={`${BASE}/icons/favicon-32.png`} />
        <link rel="icon" type="image/png" sizes="48x48" href={`${BASE}/icons/favicon-48.png`} />
        <link rel="apple-touch-icon" href={`${BASE}/icons/apple-touch-icon.png`} />
        <link rel="apple-touch-icon" sizes="180x180" href={`${BASE}/icons/apple-touch-icon.png`} />

        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              * { -webkit-tap-highlight-color: transparent; }
              *:focus, *:focus-visible, *:active {
                outline: none !important;
                box-shadow: none !important;
              }
              input, textarea, select, button, [role="button"], [data-focusable="true"] {
                outline: none !important;
                box-shadow: none !important;
                -webkit-tap-highlight-color: transparent;
              }
              input:focus, textarea:focus, select:focus, button:focus,
              [role="button"]:focus, [data-focusable="true"]:focus,
              input:focus-visible, textarea:focus-visible, button:focus-visible,
              [role="button"]:focus-visible {
                outline: none !important;
                box-shadow: none !important;
              }
              html, body, #root {
                background-color: #0A0E17;
                overscroll-behavior: none;
                margin: 0;
                height: 100%;
                min-height: 100%;
              }
              body {
                -webkit-font-smoothing: antialiased;
                user-select: none;
              }
              input, textarea {
                user-select: text;
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
