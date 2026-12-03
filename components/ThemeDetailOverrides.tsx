export const ThemeDetailOverrides = () => (
  <style>{`
    html[data-scp-theme='light'] body[data-scp-surface='home'] [class*='tradeCard'],
    html[data-scp-theme='light'] body[data-scp-surface='home'] [class*='tradeCard'] * {
      color: #f5f0e3;
    }

    html[data-scp-theme='light'] body[data-scp-surface='home'] [class*='tradeContent'] > span {
      color: #171006 !important;
    }
  `}</style>
);
