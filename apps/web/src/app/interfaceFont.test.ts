import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('interface font', () => {
  const css = readFileSync(new URL('./globals.css', import.meta.url), 'utf8');

  it('sets the Persian interface in the bundled Vazirmatn face', () => {
    assert.match(css, /font-family: 'Vazirmatn'/);
    assert.match(css, /url\('\.\.\/fonts\/vazirmatn\/vazirmatn-wght\.woff2'\)/);
    assert.match(css, /html\[lang='fa'\] \{[^}]*'Vazirmatn', 'InterVariable', sans-serif;/);
    assert.match(css, /--font-sans: var\(--font-interface\)/);
    assert.match(css, /--font-interface: 'InterVariable', sans-serif;/);
    assert.ok(existsSync(new URL('../fonts/vazirmatn/vazirmatn-wght.woff2', import.meta.url)));
    const license = readFileSync(new URL('../fonts/vazirmatn/OFL.txt', import.meta.url), 'utf8');
    assert.match(license, /SIL OPEN FONT LICENSE/);
    assert.match(license, /Vazirmatn Project Authors/);
  });
});
