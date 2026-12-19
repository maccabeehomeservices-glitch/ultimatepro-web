import base from './playwright.config.js';
export default { ...base, projects: [
  { name: 'iphone-webkit', use: { browserName: 'webkit', viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }, grep: /@xb/ },
  { name: 'desktop-webkit', use: { browserName: 'webkit', viewport: { width: 1280, height: 800 } }, grep: /@xb/ },
  { name: 'firefox', use: { browserName: 'firefox', viewport: { width: 1280, height: 800 } }, grep: /@xb/ },
  { name: 'android-chrome', use: { browserName: 'chromium', viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true }, grep: /@xb/ },
] };
