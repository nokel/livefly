(function (root) {
  const LF = root.LF || (root.LF = {});
  if (LF.uncover || (LF.core && LF.core.ready) || !/^https?:$/.test(location.protocol)) return;
  const MAX_MS = 1000;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':root{opacity:0 !important}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    LF.uncover = () => {
      try {
        sheet.replaceSync('');
      } catch {
      }
      try {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(item => item !== sheet);
      } catch {
      }
    };
    root.setTimeout(LF.uncover, MAX_MS);
  } catch {
  }
})(globalThis);
