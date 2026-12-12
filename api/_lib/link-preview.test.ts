import { describe, expect, it } from 'vitest'
import { extractPreview, isPrivateAddress, parsePublicHttpsUrl } from './link-preview.js'

describe('parsePublicHttpsUrl', () => {
  it('accepts an ordinary https link', () => {
    expect(parsePublicHttpsUrl(' https://example.vercel.app/path ').hostname).toBe(
      'example.vercel.app',
    )
  })

  it.each([
    ['http://example.com', /https/],
    ['https://localhost/', /host/],
    ['https://127.0.0.1/', /host/],
    ['https://[::1]/', /host/],
    ['https://intranet/', /host/],
    ['https://db.internal/', /host/],
    ['https://printer.local/', /host/],
    ['https://example.com:8443/', /port/],
    ['https://user:pass@example.com/', /credentials/],
    ['file:///etc/passwd', /https/],
    ['not a url', /valid/],
  ])('rejects %s', (input, message) => {
    expect(() => parsePublicHttpsUrl(input)).toThrow(message)
  })

  it('rejects non-strings', () => {
    expect(() => parsePublicHttpsUrl(undefined)).toThrow(/link/)
    expect(() => parsePublicHttpsUrl({})).toThrow(/link/)
  })
})

describe('isPrivateAddress', () => {
  it.each([
    '10.0.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.5.4',
    '192.168.1.1',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:10.0.0.1',
    'not-an-ip',
  ])('treats %s as private', (address) => {
    expect(isPrivateAddress(address)).toBe(true)
  })

  it.each(['8.8.8.8', '76.76.21.21', '172.32.0.1', '2606:4700:4700::1111'])(
    'treats %s as public',
    (address) => {
      expect(isPrivateAddress(address)).toBe(false)
    },
  )
})

describe('extractPreview', () => {
  const base = 'https://demo.vercel.app/'

  it('reads Open Graph tags and resolves relative URLs', () => {
    const preview = extractPreview(
      `<html><head><title>Fallback</title>
        <meta property="og:title" content="Demo &amp; Co">
        <meta content="A thing" property="og:description">
        <meta property="og:image" content="/og.png">
        <link rel="icon" href="/favicon.svg">
        <link rel="apple-touch-icon" href="/touch.png">
      </head></html>`,
      base,
    )

    expect(preview).toEqual({
      url: base,
      title: 'Demo & Co',
      description: 'A thing',
      image: 'https://demo.vercel.app/og.png',
      icon: 'https://demo.vercel.app/touch.png',
    })
  })

  it('falls back to <title> and reports a missing image as empty', () => {
    const preview = extractPreview('<title>Just a title</title>', base)
    expect(preview.title).toBe('Just a title')
    expect(preview.image).toBe('')
    expect(preview.icon).toBe('')
  })

  it('never returns a non-https image', () => {
    const preview = extractPreview(
      '<meta property="og:image" content="http://insecure.example/og.png">' +
        '<meta name="twitter:image" content="javascript:alert(1)">',
      base,
    )
    expect(preview.image).toBe('')
  })

  it('ignores data: icons', () => {
    expect(extractPreview('<link rel="icon" href="data:image/svg+xml,<svg/>">', base).icon).toBe('')
  })
})
