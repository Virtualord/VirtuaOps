import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './button';

describe('Button', () => {
  it('renders exactly one slotted child when asChild is set', () => {
    const html = renderToStaticMarkup(
      createElement(
        Button,
        { asChild: true },
        createElement('a', { href: '/tickets' }, 'Open ticket queue'),
      ),
    );

    expect(html).toContain('<a');
    expect(html).toContain('href="/tickets"');
    expect(html).toContain('Open ticket queue');
    expect(html).not.toContain('<button');
  });

  it('keeps the loading indicator in the native button branch', () => {
    const html = renderToStaticMarkup(createElement(Button, { loading: true }, 'Save'));

    expect(html).toContain('<button');
    expect(html).toContain('animate-spin');
    expect(html).toContain('Save');
  });
});
