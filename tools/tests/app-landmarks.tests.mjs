// The app's page puts its composer and its tab bar inside named landmarks. axe-core's region rule
// ("all page content should be contained by landmarks") reports any control that sits outside every
// header, main, nav, footer or named section, and a nav that carries role="tablist" is no longer a
// landmark, so the tab list has to live inside the nav, not be it. This reads public/index.html as
// markup, so it runs without a browser; the rendered proof is the axe run in verify/web.
// Run: node --test tools/tests/app-landmarks.tests.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const html = readFileSync(new URL('../app/public/index.html', import.meta.url), 'utf8')
// The HTML void elements, which never have a closing tag. SVG shapes (path, circle) are not void in
// HTML: they close with `/>`, and one written without the slash is dropped from the open-element
// stack when its parent's closing tag (</svg>) arrives, so it cannot swallow the markup after it.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

// Each element with its tag, its attributes and the chain of ancestors from the root down.
function elements(source) {
  const body = source.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/g, '')
  const out = []
  const stack = []
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
    const [, closing, tag, rest, selfClosing] = m
    if (closing) {
      const at = stack.map(e => e.tag).lastIndexOf(tag)
      if (at >= 0) stack.length = at
      continue
    }
    const attrs = Object.fromEntries([...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(a => [a[1], a[2] ?? '']))
    const el = { tag, attrs, ancestors: [...stack] }
    out.push(el)
    if (!selfClosing && !VOID.has(tag)) stack.push(el)
  }
  return out
}

const els = elements(html)
const byId = id => {
  const el = els.find(e => e.attrs.id === id)
  assert.ok(el, `#${id} is in index.html`)
  return el
}
const named = el => Boolean(el.attrs['aria-label'] || el.attrs['aria-labelledby'])
// A landmark an author can see in the markup: nav, header, main, footer, aside, and a form or section that has a name.
const isLandmark = el => ['nav', 'header', 'main', 'footer', 'aside'].includes(el.tag) || (['form', 'section'].includes(el.tag) && named(el))

test('the tab list sits inside a named nav and is not the nav itself', () => {
  const tabs = byId('tabs')
  assert.equal(tabs.attrs.role, 'tablist', '#tabs is the tablist')
  assert.notEqual(tabs.tag, 'nav', 'a nav that is also a tablist stops being a landmark')
  const nav = tabs.ancestors.findLast(a => a.tag === 'nav')
  assert.ok(nav, '#tabs is inside a nav')
  assert.ok(named(nav), 'the nav has an accessible name')
})

test('the composer, its label and its field sit inside a landmark of their own', () => {
  const composer = byId('composer')
  assert.ok(isLandmark(composer), '#composer is a landmark')
  assert.ok(named(composer) || composer.tag === 'footer', '#composer has an accessible name')
  for (const id of ['draft', 'send']) {
    assert.ok(byId(id).ancestors.some(a => a.attrs.id === 'composer'), `#${id} is inside #composer`)
  }
  const label = els.find(e => e.tag === 'label' && e.attrs.for === 'draft')
  assert.ok(label?.ancestors.some(a => a.attrs.id === 'composer'), "the draft's label is inside #composer")
})

test('the header and the main view stay landmarks, and every landmark that is a nav, form or section is named', () => {
  assert.ok(byId('main').tag === 'main', '#main is a main')
  assert.ok(els.some(e => e.tag === 'header'), 'the page has a header')
  for (const e of els.filter(e => ['nav', 'section'].includes(e.tag))) assert.ok(named(e), `<${e.tag} ${e.attrs.id ?? e.attrs.class ?? ''}> has an accessible name`)
})
