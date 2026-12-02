import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { ComponentPropsWithoutRef, PropsWithChildren } from 'react';

const DESCRIPTION =
  'EcoScan — scan it, sort it, watch your recycling impact add up.';

export default function RootDocument({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } =
    useServerDocumentContext();
  const lang = (htmlAttributes as ComponentPropsWithoutRef<'html'> | undefined)
    ?.lang;

  return (
    <html lang={lang ?? 'en'} {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
        <ScrollViewStyleReset />

        <title>EcoScan</title>
        <meta name="description" content={DESCRIPTION} />
        <meta name="theme-color" content="#22C55E" />

        <meta property="og:title" content="EcoScan" />
        <meta property="og:description" content={DESCRIPTION} />

        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;700&display=swap"
        />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="stylesheet" href="/global.css" />

        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
