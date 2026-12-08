import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * HTML للجذر على الويب: إزالة هالة التركيز الزرقاء الافتراضية على الحقول.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              * { -webkit-tap-highlight-color: transparent; }
              input, textarea, select, button {
                outline: none !important;
                box-shadow: none !important;
              }
              input:focus, textarea:focus, select:focus {
                outline: none !important;
                box-shadow: none !important;
              }
              [data-focusable="true"]:focus, [role="button"]:focus {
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
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
